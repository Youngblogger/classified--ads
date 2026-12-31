<?php

namespace App\Support;

class AdModerationReasons
{
    public const REASONS = [
        [
            'key' => 'misleading_false',
            'label' => 'Misleading or False Advertisement',
            'description' => 'The advertisement contains inaccurate, deceptive or misleading information.',
        ],
        [
            'key' => 'community_guidelines',
            'label' => 'Violation of Community Guidelines',
            'description' => 'The advertisement violates iList community standards or posting policies.',
        ],
        [
            'key' => 'suspected_fraud',
            'label' => 'Suspected Fraudulent Activity',
            'description' => 'The advertisement contains suspicious information or activity that may indicate potential fraud.',
        ],
        [
            'key' => 'prohibited_item',
            'label' => 'Prohibited or Restricted Item',
            'description' => 'The advertisement promotes goods or services prohibited under iList policies.',
        ],
        [
            'key' => 'duplicate',
            'label' => 'Duplicate Advertisement',
            'description' => 'The same or substantially similar advertisement has been posted multiple times.',
        ],
        [
            'key' => 'inappropriate_content',
            'label' => 'Inappropriate Content',
            'description' => 'The advertisement contains offensive, abusive or inappropriate content.',
        ],
        [
            'key' => 'incorrect_category',
            'label' => 'Incorrect Category',
            'description' => 'The advertisement has been posted under an unrelated or incorrect category.',
        ],
        [
            'key' => 'misleading_images',
            'label' => 'Misleading Images or Description',
            'description' => "The advertisement's images or description do not accurately represent the advertised item or service.",
        ],
        [
            'key' => 'invalid_contact',
            'label' => 'Invalid Contact Information',
            'description' => 'The advertisement contains incorrect, misleading or unverifiable contact information.',
        ],
        [
            'key' => 'other_policy_violation',
            'label' => 'Other Policy Violation',
            'description' => 'The advertisement violates another applicable iList policy.',
        ],
    ];

    public static function all(): array
    {
        return self::REASONS;
    }

    public static function keys(): array
    {
        return array_column(self::REASONS, 'key');
    }

    public static function labelFor(?string $key): ?string
    {
        if (!$key) {
            return null;
        }
        foreach (self::REASONS as $reason) {
            if ($reason['key'] === $key) {
                return $reason['label'];
            }
        }
        // Allow legacy/freeform reasons to still display
        return $key;
    }

    public static function isValid(?string $key): bool
    {
        if (!$key) {
            return false;
        }
        return in_array($key, self::keys(), true);
    }
}
