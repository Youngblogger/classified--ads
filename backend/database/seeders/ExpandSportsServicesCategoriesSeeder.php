<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ExpandSportsServicesCategoriesSeeder extends Seeder
{
    public function run(): void
    {
        $data = [
            'sports' => [
                'name' => 'Sports & Outdoors',
                'subs' => [
                    ['name' => 'Sports Equipment', 'children' => [
                        'Football Equipment','Basketball Equipment','Tennis Equipment','Boxing Equipment','Volleyball Equipment','Badminton Equipment','Table Tennis Equipment','Rugby Equipment'
                    ]],
                    ['name' => 'Fitness & Gym Equipment', 'children' => [
                        'Treadmills','Dumbbells','Weightlifting Equipment','Exercise Bikes','Gym Machines','Yoga Equipment','Resistance Bands','Fitness Accessories'
                    ]],
                    ['name' => 'Outdoor & Camping', 'children' => [
                        'Camping Tents','Camping Chairs','Camping Tables','Hiking Equipment','Fishing Equipment','Outdoor Backpacks','Sleeping Bags','Outdoor Lighting'
                    ]],
                    ['name' => 'Bicycles & Cycling', 'children' => [
                        'Mountain Bikes','Road Bikes','Electric Bikes','BMX Bikes','Folding Bikes','Bicycle Helmets','Bicycle Parts','Cycling Accessories'
                    ]],
                    ['name' => 'Musical Instruments', 'children' => [
                        'Acoustic Guitars','Electric Guitars','Keyboards','Digital Pianos','Drums','Microphones','Violins','Musical Accessories'
                    ]],
                    ['name' => 'Arts & Crafts', 'children' => [
                        'Painting Supplies','Drawing Materials','Art Canvases','Craft Supplies','Handmade Crafts','Sculpting Materials','Calligraphy Supplies','Art Tools'
                    ]],
                    ['name' => 'Games & Hobbies', 'children' => [
                        'Board Games','Puzzles','Collectibles','Model Kits','Chess Sets','Card Games','Hobby Supplies','Outdoor Games'
                    ]],
                    ['name' => 'Sportswear & Accessories', 'children' => [
                        'Sports Jerseys','Tracksuits','Sports Shoes','Gym Wear','Sports Bags','Sports Watches','Protective Gear','Sports Accessories'
                    ]],
                    ['name' => 'Swimming & Water Sports', 'children' => [
                        'Swimming Goggles','Swimming Costumes','Swimming Pools','Diving Equipment','Surfing Equipment','Life Jackets','Swimming Accessories','Water Sports Equipment'
                    ]],
                    ['name' => 'Trophies, Awards & Memorabilia', 'children' => [
                        'Sports Trophies','Gold Medals','Silver Medals','Bronze Medals','Award Plaques','Championship Awards','Sports Memorabilia','Collectible Autographs'
                    ]],
                ],
            ],
            'services' => [
                'name' => 'Services',
                'subs' => [
                    ['name' => 'Home Services', 'children' => [
                        'House Cleaning','Plumbing','Electrical Services','Painting','Carpentry','Pest Control','Gardening','Home Maintenance'
                    ]],
                    ['name' => 'Professional Services', 'children' => [
                        'Legal Services','Accounting','Business Consulting','Financial Consulting','Human Resources','Administrative Support','Tax Consulting','Project Management'
                    ]],
                    ['name' => 'Technology & IT Services', 'children' => [
                        'Web Development','Software Development','Mobile App Development','Graphic Design','Computer Repairs','IT Support','Database Management','Cybersecurity Services'
                    ]],
                    ['name' => 'Events & Entertainment', 'children' => [
                        'Event Planning','DJ Services','MC Services','Photography','Videography','Event Decoration','Sound System Rental','Event Equipment Rental'
                    ]],
                    ['name' => 'Education & Training', 'children' => [
                        'Private Tutoring','Online Classes','Computer Training','Language Lessons','Music Lessons','Professional Training','Examination Preparation','Vocational Training'
                    ]],
                    ['name' => 'Automotive Services', 'children' => [
                        'Car Repairs','Car Wash','Auto Diagnostics','Vehicle Towing','Auto Electrical Services','Vehicle Maintenance','Car Painting','Auto Body Repairs'
                    ]],
                    ['name' => 'Beauty & Personal Care', 'children' => [
                        'Hair Styling','Barbing Services','Makeup Artists','Nail Services','Spa Services','Skincare Services','Massage Services','Beauty Consultancy'
                    ]],
                    ['name' => 'Moving, Delivery & Logistics', 'children' => [
                        'Moving Services','Home Relocation','Delivery Services','Logistics','Haulage','Courier Services','Furniture Transportation','Warehousing Services'
                    ]],
                    ['name' => 'Catering & Food Services', 'children' => [
                        'Catering Services','Private Chefs','Cake Making','Food Delivery','Event Catering','Outdoor Catering','Meal Preparation','Small Chops Services'
                    ]],
                    ['name' => 'Business, Marketing & Creative Services', 'children' => [
                        'Printing Services','Branding','Digital Marketing','Social Media Management','Advertising','Content Creation','Video Editing','Copywriting'
                    ]],
                ],
            ],
        ];

        $now = now();
        $created = ['subs' => 0, 'children' => 0];
        $reused = ['subs' => 0, 'children' => 0];

        foreach ($data as $mainSlug => $block) {
            $main = DB::table('categories')->where('slug', $mainSlug)->whereNull('parent_id')->first();
            if (!$main) {
                $this->command?->warn("Main category not found: {$mainSlug}");
                continue;
            }

            $subSort = (int) DB::table('categories')->where('parent_id', $main->id)->max('sort_order');
            foreach ($block['subs'] as $subIndex => $subDef) {
                $subName = $subDef['name'];
                $subSlug = Str::slug($subName);

                $sub = DB::table('categories')
                    ->where('parent_id', $main->id)
                    ->where(function ($q) use ($subSlug, $subName) {
                        $q->where('slug', $subSlug)->orWhereRaw('LOWER(name) = ?', [mb_strtolower($subName)]);
                    })
                    ->first();

                if (!$sub) {
                    $subSort++;
                    $subId = DB::table('categories')->insertGetId([
                        'name' => $subName,
                        'slug' => $this->uniqueSlug($subSlug),
                        'parent_id' => $main->id,
                        'level' => 1,
                        'is_active' => true,
                        'is_featured' => false,
                        'is_trending' => false,
                        'ad_count' => 0,
                        'sort_order' => $subSort,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                    $sub = DB::table('categories')->where('id', $subId)->first();
                    $created['subs']++;
                } else {
                    $reused['subs']++;
                }

                $childSort = (int) DB::table('categories')->where('parent_id', $sub->id)->max('sort_order');
                foreach ($subDef['children'] as $childName) {
                    $childSlug = Str::slug($childName);
                    $existingChild = DB::table('categories')
                        ->where('parent_id', $sub->id)
                        ->where(function ($q) use ($childSlug, $childName) {
                            $q->where('slug', $childSlug)->orWhereRaw('LOWER(name) = ?', [mb_strtolower($childName)]);
                        })
                        ->first();

                    if ($existingChild) {
                        $reused['children']++;
                        continue;
                    }

                    // Also avoid global slug collision if slug column is unique-ish in practice
                    $finalSlug = $this->uniqueSlug($childSlug);

                    $childSort++;
                    DB::table('categories')->insert([
                        'name' => $childName,
                        'slug' => $finalSlug,
                        'parent_id' => $sub->id,
                        'level' => 2,
                        'is_active' => true,
                        'is_featured' => false,
                        'is_trending' => false,
                        'ad_count' => 0,
                        'sort_order' => $childSort,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                    $created['children']++;
                }
            }
        }

        $this->command?->info('Created subs: ' . $created['subs'] . ', children: ' . $created['children']);
        $this->command?->info('Reused subs: ' . $reused['subs'] . ', children: ' . $reused['children']);
    }

    private function uniqueSlug(string $base): string
    {
        $slug = $base;
        $i = 2;
        while (DB::table('categories')->where('slug', $slug)->exists()) {
            $slug = $base . '-' . $i;
            $i++;
        }
        return $slug;
    }
}
