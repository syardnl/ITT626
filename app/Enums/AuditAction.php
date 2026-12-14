<?php

namespace App\Enums;

enum AuditAction: string
{
    case SignedIn = 'auth.signed_in';
    case SignInFailed = 'auth.sign_in_failed';
    case PasswordSet = 'auth.password_set';
    case InviteSent = 'account.invite_sent';
    case Created = 'created';
    case Updated = 'updated';
    case Deactivated = 'deactivated';
    case Reactivated = 'reactivated';
    case Reviewed = 'complaint.reviewed';
    case Classified = 'complaint.classified';
    case Assigned = 'complaint.assigned';
    case Reassigned = 'complaint.reassigned';
    case WorkStarted = 'complaint.work_started';
    case WorkCompleted = 'complaint.work_completed';
    case WorkApproved = 'complaint.work_approved';
    case WorkReturned = 'complaint.work_returned';
    case Closed = 'complaint.closed';
    case ResidentReturned = 'complaint.resident_returned';
    case RecurringAcknowledged = 'recurring.acknowledged';
    case RecurringDismissed = 'recurring.dismissed';
    case ReportExportRequested = 'report.export_requested';
    case AiSummaryRequested = 'report.ai_summary_requested';
}
