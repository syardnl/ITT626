<?php

namespace App\Http\Requests\Reports;

use App\Services\Reports\ReportFilters;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

/**
 * An operations report's scope: dates default to the last full calendar month; the range may not
 * run backwards or span more than twelve months. Unknown Location, Category or Technician ids are
 * refused rather than silently giving an empty report.
 */
class ReportFiltersRequest extends FormRequest
{
    protected function prepareForValidation(): void
    {
        if (! $this->filled('from') && ! $this->filled('to')) {
            [$from, $to] = ReportFilters::defaultRange();
            $this->merge(['from' => $from, 'to' => $to]);
        }
    }

    public function rules(): array
    {
        return [
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
            'location_id' => ['nullable', 'integer', 'exists:locations,id'],
            'category_id' => ['nullable', 'integer', 'exists:complaint_categories,id'],
            'technician_id' => ['nullable', 'integer', 'exists:technicians,id'],
        ];
    }

    public function messages(): array
    {
        return [
            'to.after_or_equal' => 'The end date cannot be before the start date.',
            'location_id.exists' => 'Choose a Location from the list.',
            'category_id.exists' => 'Choose a Category from the list.',
            'technician_id.exists' => 'Choose a Technician from the list.',
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator) {
            if ($validator->errors()->hasAny(['from', 'to'])) {
                return;
            }
            $from = CarbonImmutable::parse($this->input('from'));
            if ($from->addMonths(ReportFilters::MAX_MONTHS)->lte(CarbonImmutable::parse($this->input('to')))) {
                $validator->errors()->add('to', 'A report can cover at most 12 months.');
            }
        }];
    }

    public function filters(): ReportFilters
    {
        return ReportFilters::fromArray($this->validated());
    }
}
