<?php

namespace App\Http\Requests\Reports;

use App\Models\ReportExport;
use Illuminate\Validation\Rule;

/** Exporting takes the same filters as the preview, plus the file format. */
class StoreReportExportRequest extends ReportFiltersRequest
{
    public function rules(): array
    {
        return [...parent::rules(), 'format' => ['required', Rule::in(ReportExport::FORMATS)]];
    }

    public function messages(): array
    {
        return [...parent::messages(), 'format.in' => 'Choose PDF or Excel.'];
    }

    public function fileFormat(): string
    {
        return $this->validated('format');
    }
}
