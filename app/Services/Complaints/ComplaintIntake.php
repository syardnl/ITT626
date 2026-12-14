<?php

namespace App\Services\Complaints;

use App\Enums\AffectedUnits;
use App\Enums\AuditAction;
use App\Enums\ComplaintStatus;
use App\Enums\Urgency;
use App\Jobs\SuggestComplaintClassification;
use App\Models\AiSuggestion;
use App\Models\Complaint;
use App\Models\ComplaintSubmissionKey;
use App\Models\Location;
use App\Models\User;
use App\Services\Audit\AuditTrail;
use App\Services\Notifications\ComplaintNotifier;
use App\Services\Sla\SlaClock;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Throwable;

/** Records a Resident's new Complaint as Reported, with its Priority Score, reference, first history row, Repair Cycle 1 and photos. */
class ComplaintIntake
{
    public function __construct(
        private readonly ReferenceNumbers $references,
        private readonly AuditTrail $audit,
        private readonly EvidencePhotos $photos,
        private readonly SlaClock $sla,
        private readonly ComplaintNotifier $notifier,
    ) {}

    /**
     * @param  array<string, mixed>  $answers  validated submission fields, location_id resolved
     * @param  array<int, UploadedFile>  $files  report photos, at most five
     * @param  ?string  $key  the Idempotency-Key: a repeat from the same Resident returns the original Complaint
     *
     * @throws ValidationException when a photo cannot be used; nothing is saved
     */
    public function submit(User $reporter, array $answers, array $files = [], ?string $key = null): Complaint
    {
        // A retry of a submission that already succeeded: hand back what it created.
        if ($original = $this->submittedWith($reporter, $key)) {
            return $original;
        }

        // Image work happens before the transaction, so the reference counter is not locked meanwhile.
        $photos = $this->photos->prepare($files);
        $written = [];

        try {
            return $this->record($reporter, $answers, $photos, $written, $key);
        } catch (Throwable $failure) {
            $this->photos->discard($written);   // the rows rolled back; the files must go too

            // The same key arrived twice at once and the other request committed first.
            if ($failure instanceof UniqueConstraintViolationException && $original = $this->submittedWith($reporter, $key)) {
                return $original;
            }
            throw $failure;
        }
    }

    /**
     * An advisory AI suggestion (design §10): recorded as pending and asked for after the commit,
     * or marked unavailable at once when AI is off. It never holds up or fails the submission.
     */
    private function requestAiSuggestion(Complaint $complaint): void
    {
        if (config('ai.provider') === 'none') {
            AiSuggestion::create(['complaint_id' => $complaint->id, 'status' => AiSuggestion::UNAVAILABLE]);

            return;
        }
        $suggestion = AiSuggestion::create(['complaint_id' => $complaint->id, 'status' => AiSuggestion::PENDING]);
        SuggestComplaintClassification::dispatch($suggestion)->afterCommit();
    }

    private function submittedWith(User $reporter, ?string $key): ?Complaint
    {
        if ($key === null) {
            return null;
        }

        return ComplaintSubmissionKey::query()->where('user_id', $reporter->id)->where('key', $key)->first()?->complaint;
    }

    /**
     * @param  list<PreparedPhoto>  $photos
     * @param  list<string>  $written
     */
    private function record(User $reporter, array $answers, array $photos, array &$written, ?string $key): Complaint
    {
        return DB::transaction(function () use ($reporter, $answers, $photos, &$written, $key) {
            // A retried attempt starts clean: files from the attempt that deadlocked are removed.
            $this->photos->discard($written);
            $written = [];

            $location = Location::findOrFail($answers['location_id']);
            $score = PriorityScore::calculate(
                Urgency::from($answers['urgency']),
                (bool) $answers['safety_risk'],
                AffectedUnits::from($answers['affected_units']),
                $location->effectiveImportance(),
                (bool) $answers['essential_service_down'],
            );

            $complaint = Complaint::create([
                ...$answers,
                'reference_no' => $this->references->next(),
                'reporter_id' => $reporter->id,
                'priority_score' => $score->score,
                'priority_breakdown' => $score->breakdown,
                'priority_rule_version' => PriorityScore::RULE_VERSION,
                'initial_priority' => $score->priority,
                'priority' => $score->priority,
                'status' => ComplaintStatus::Reported,
            ]);

            $complaint->statusHistory()->create(['changed_by' => $reporter->id, 'to_status' => ComplaintStatus::Reported]);
            $this->sla->startCycle($complaint, 1, $complaint->created_at);
            $this->photos->store($complaint, $reporter, $photos, $written);
            if ($key !== null) {
                ComplaintSubmissionKey::create(['user_id' => $reporter->id, 'key' => $key, 'complaint_id' => $complaint->id]);
            }
            $this->audit->recordChange(AuditAction::Created, $complaint);
            $this->notifier->submitted($complaint, $reporter);
            $this->requestAiSuggestion($complaint);

            return $complaint;
        }, attempts: 3);   // retried if the database reports a deadlock
    }
}
