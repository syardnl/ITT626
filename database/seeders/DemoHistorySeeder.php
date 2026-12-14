<?php

namespace Database\Seeders;

use App\Enums\AffectedUnits;
use App\Enums\ComplaintStatus;
use App\Enums\EvidenceType;
use App\Enums\Priority;
use App\Enums\ResidentDecision;
use App\Enums\Urgency;
use App\Enums\VerificationDecision;
use App\Models\Category;
use App\Models\Complaint;
use App\Models\User;
use App\Services\Assignments\AssignmentDetails;
use App\Services\Complaints\ComplaintIntake;
use App\Services\Complaints\ComplaintWorkflow;
use App\Services\Complaints\CompletionDetails;
use App\Services\Complaints\ResidentAnswer;
use App\Services\Reports\ReportFilters;
use Carbon\CarbonImmutable;
use Database\Seeders\Concerns\FakesAiSuggestions;
use Database\Seeders\Concerns\SubmitsSampleComplaints;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Date;

/**
 * Last calendar month's history, so the Reports page's default range has something to show: 13
 * Complaints reported on different days, each moved through ComplaintWorkflow at realistic times
 * with the clock set back. Each gets a FakeProvider suggestion a minute after it is reported; the
 * Manager's classification agrees with some and not others, and one suggestion failed (#72).
 * A re-run finds each Complaint by its Idempotency-Key and carries on from where it is.
 * Called by DemoSeeder, with AI off, after the accounts exist.
 */
class DemoHistorySeeder extends Seeder
{
    use FakesAiSuggestions, SubmitsSampleComplaints;

    private const PATH = [
        ComplaintStatus::Reported, ComplaintStatus::UnderReview, ComplaintStatus::Assigned, ComplaintStatus::InProgress,
        ComplaintStatus::PendingVerification, ComplaintStatus::Resolved, ComplaintStatus::Closed,
    ];

    /**
     * [key, day of the month, reporter (1 Rina, 2 Nadia), Location, the reporter's Category, answers,
     *  the Manager's Category and Priority (null: not classified yet), where it ends, cost in MYR, rating].
     * The FakeProvider's answer for each is in the comment.
     */
    private const CASES = [
        // fake: Lift / High → both agree
        ['history-lift', 2, 2, 'A-LIFT-1', 'lift', ['Lift stops between floors', 'The lift stopped between floors 2 and 3 twice this morning with people inside.', Urgency::High, false, AffectedUnits::Many, true], ['lift', Priority::High], ComplaintStatus::Closed, '320.00', 4],
        // fake: Plumbing / Medium → both agree
        ['history-sink', 3, 1, 'A-01-01', 'plumbing', ['Leak under the kitchen sink', 'A slow leak under my kitchen sink has soaked the cabinet floor.', Urgency::Medium, false, AffectedUnits::One, false], ['plumbing', Priority::Medium], ComplaintStatus::Closed, '85.00', 5],
        // fake: Lighting / Medium → Priority only
        ['history-corridor', 5, 2, 'A-02-CORRIDOR', 'lighting', ['Corridor lights not working', 'Half of the corridor lights on floor 2 stay off at night.', Urgency::Low, false, AffectedUnits::Several, false], ['electrical', Priority::Medium], ComplaintStatus::Resolved, '40.00', null],
        // fake: Fire safety / Medium → Category only
        ['history-alarm', 6, 1, 'A-STAIR', 'fire_safety', ['Smoke alarm beeping in stairwell', 'The detector on the stairwell landing beeps every minute, day and night.', Urgency::Medium, false, AffectedUnits::Many, false], ['fire_safety', Priority::High], ComplaintStatus::Closed, '60.00', 4],
        // fake: Facilities / Medium → Category only
        ['history-pool', 8, 2, 'POOL', 'facilities', ['Pool pump making a loud noise', 'The pool filter motor is very noisy from early morning.', Urgency::Low, false, AffectedUnits::Many, false], ['facilities', Priority::Low], ComplaintStatus::Closed, '150.00', 3],
        // fake: Security / High → both agree
        ['history-barrier', 9, 1, 'GUARDHOUSE', 'security', ['Guardhouse barrier gate stuck open', 'The entrance barrier gate stays up, so any car can drive in.', Urgency::High, false, AffectedUnits::Many, true], ['security', Priority::High], ComplaintStatus::Closed, '210.00', 5],
        // fake: Sanitation / Medium → both agree
        ['history-rubbish', 12, 2, 'B-LOBBY', 'sanitation', ['Rubbish not collected at Block B', 'Rubbish bags have piled up beside the Block B lobby for three days.', Urgency::Medium, false, AffectedUnits::Many, false], ['sanitation', Priority::Medium], ComplaintStatus::InProgress, null, null],
        // fake: Structural / Critical → Category only
        ['history-crack', 14, 1, 'CARPARK', 'structural', ['Crack in the car park ceiling', 'A long crack has opened in the ceiling above the car park ramp.', Urgency::Medium, true, AffectedUnits::Many, false], ['structural', Priority::High], ComplaintStatus::Assigned, null, null],
        // fake: Landscaping / Critical → both agree
        ['history-tree', 15, 2, 'PLAYGROUND', 'landscaping', ['Tree branch hanging over the playground', 'A large branch has split and hangs over the swings.', Urgency::Medium, true, AffectedUnits::Many, false], ['landscaping', Priority::Critical], ComplaintStatus::Closed, '120.00', 5],
        // fake: Electrical / Low → both agree
        ['history-socket', 16, 1, 'A-LOBBY', 'electrical', ['Lobby power socket not working', 'The socket beside the notice board has no power.', Urgency::Low, false, AffectedUnits::One, false], ['electrical', Priority::Low], ComplaintStatus::PendingVerification, '35.00', null],
        // fake: Plumbing / Medium → neither
        ['history-drain', 19, 2, 'PUMP', 'sanitation', ['Bad smell from the drain in the pump room', 'The floor drain in the pump room smells strongly.', Urgency::Medium, false, AffectedUnits::One, false], ['sanitation', Priority::Low], ComplaintStatus::Closed, '55.00', 4],
        // suggestion failed → left out of the agreement report
        ['history-swing', 20, 1, 'PLAYGROUND', 'facilities', ['Playground swing chain broken', 'One chain of the small swing has snapped.', Urgency::Low, false, AffectedUnits::One, false], ['facilities', Priority::Low], ComplaintStatus::Closed, '30.00', 5],
        // reviewed, not yet classified
        ['history-door', 22, 2, 'B-LOBBY', 'facilities', ['Lobby door closer slams', 'The Block B lobby door slams shut very hard.', Urgency::Low, false, AffectedUnits::Several, false], null, ComplaintStatus::UnderReview, null, null],
    ];

    private User $manager;

    private User $technician;

    public function __construct(private readonly ComplaintWorkflow $workflow) {}

    public function run(ComplaintIntake $intake): void
    {
        $this->manager = User::where('email', 'manager@demo.test')->firstOrFail();
        $this->technician = User::where('email', 'technician@demo.test')->firstOrFail();
        $reporters = [1 => User::where('email', 'resident@demo.test')->firstOrFail(), 2 => User::where('email', 'resident2@demo.test')->firstOrFail()];
        $was = Date::hasTestNow() ? Date::now() : null;   // a test's frozen clock is put back afterwards
        $monthStart = CarbonImmutable::parse(ReportFilters::defaultRange()[0], ReportFilters::timezone());

        try {
            foreach (self::CASES as [$key, $day, $reporter, $location, $category, $answers, $decision, $target, $cost, $rating]) {
                $reportedAt = $monthStart->addDays($day - 1)->setTime(9, 0);
                [$title, $description, $urgency, $safety, $affected, $essential] = $answers;

                Date::setTestNow($reportedAt);
                $complaint = $this->submit($intake, $reporters[$reporter], $key, $location, $category, [
                    'title' => $title, 'description' => $description, 'urgency' => $urgency, 'safety_risk' => $safety,
                    'affected_units' => $affected, 'essential_service_down' => $essential,
                ], [abs(crc32($key)) % 200, 90, 140]);
                $this->fakeSuggestion($complaint, $reportedAt->addMinute(), fail: $key === 'history-swing');

                $this->advance($complaint, $reportedAt, $reporters[$reporter], $decision, $target, $key, $cost, $rating);
            }
        } finally {
            Date::setTestNow($was);
        }
    }

    /** Each next workflow action at its own time after the report; one already done is skipped. */
    private function advance(Complaint $complaint, CarbonImmutable $reportedAt, User $reporter, ?array $decision, ComplaintStatus $target, string $key, ?string $cost, ?int $rating): void
    {
        $goal = array_search($target, self::PATH, true);

        while (($at = array_search($complaint->status, self::PATH, true)) !== false && $at < $goal) {
            $id = $complaint->id;
            match ($complaint->status) {
                ComplaintStatus::Reported => $this->at($reportedAt->addMinutes(90), fn () => $this->workflow->beginReview($this->manager, $id, null)),
                ComplaintStatus::UnderReview => $this->at($reportedAt->addHours(2), fn () => $this->classifyAndAssign($complaint, $decision)),
                ComplaintStatus::Assigned => $this->at($reportedAt->addDay(), fn () => $this->workflow->startWork($this->technician, $id, null)),
                ComplaintStatus::InProgress => $this->at($reportedAt->addDay()->addHours(6), fn () => $this->completeWork($complaint, $key, $cost)),
                ComplaintStatus::PendingVerification => $this->at($reportedAt->addDays(2)->addHour(), fn () => $this->workflow->verify($this->manager, $id, VerificationDecision::Approve, null, null)),
                ComplaintStatus::Resolved => $this->at($reportedAt->addDays(3)->addHours(9), fn () => $this->workflow->answerResolution($reporter, $id, new ResidentAnswer(
                    ResidentDecision::Confirm, score: $rating, feedback: $rating >= 5 ? 'Sorted quickly, thank you.' : null,
                ), null)),
            };
            $complaint = $complaint->fresh();
        }
    }

    private function at(CarbonImmutable $time, callable $action): void
    {
        Date::setTestNow($time);
        $action();
    }

    /** The Manager's own Category and Priority, with a reason when it differs from the Priority Score's; then assign unless it stops at review. */
    private function classifyAndAssign(Complaint $complaint, ?array $decision): void
    {
        if ($decision === null) {
            return;   // stays Under Review: not yet classified
        }
        [$categoryKey, $priority] = $decision;
        $reason = $priority === $complaint->initial_priority ? null : 'Judged on the resident\'s description and the location.';
        $this->workflow->classify($this->manager, $complaint->id, Category::where('key', $categoryKey)->firstOrFail(), $priority, $reason, null);

        Date::setTestNow(Date::now()->addMinutes(15));
        $this->workflow->assign($this->manager, $complaint->id, new AssignmentDetails($this->technician->technician->id), null);
    }

    private function completeWork(Complaint $complaint, string $key, ?string $cost): void
    {
        $photos = [
            ['file' => $this->samplePhoto("Before: {$complaint->title}", [120, 53, 15], 'BEFORE'), 'type' => EvidenceType::BeforePhoto],
            ['file' => $this->samplePhoto("After: {$complaint->title}", [22, 163, 74], 'AFTER'), 'type' => EvidenceType::AfterPhoto],
        ];

        try {
            $this->workflow->completeWork($this->technician, $complaint->id, new CompletionDetails(
                repairResult: 'Repaired and tested; working normally.',
                partsUsed: null,
                notes: null,
                expenses: [['description' => 'Parts and materials', 'quantity' => '1', 'amount' => $cost ?? '0.00']],
                photos: $photos,
                key: "{$key}-completion",
            ), null);
        } finally {
            array_map(fn (array $photo) => @unlink($photo['file']->getRealPath()), $photos);
        }
    }
}
