<?php

namespace Database\Seeders;

use App\Models\Category;
use Illuminate\Database\Seeder;

class EnsureSixteenParentCategoriesSeeder extends Seeder
{
    public function run(): void
    {
        $parents = $this->parentCategories();

        foreach ($parents as $index => $parentData) {
            $subcategories = $parentData['subcategories'] ?? [];
            unset($parentData['subcategories']);

            $existing = Category::where('slug', $parentData['slug'])->first();

            $payload = [
                'name' => $parentData['name'],
                'slug' => $parentData['slug'],
                'icon' => $parentData['icon'] ?? ($existing?->icon ?? 'Tag'),
                'description' => $parentData['description'] ?? $existing?->description,
                'is_active' => true,
                'sort_order' => $index,
                'parent_id' => null,
            ];

            // Preserve existing IDs and existing image/ad_count/relationships.
            if ($existing) {
                $existing->fill($payload);
                $existing->save();
                $parent = $existing;
            } else {
                $parent = Category::create($payload);
            }

            foreach ($subcategories as $subIndex => $subData) {
                $subPayload = [
                    'name' => $subData['name'],
                    'slug' => $subData['slug'],
                    'icon' => $subData['icon'] ?? 'Tag',
                    'description' => $subData['description'] ?? null,
                    'is_active' => true,
                    'sort_order' => $subIndex,
                    'parent_id' => $parent->id,
                ];

                $existingSub = Category::where('slug', $subData['slug'])->first();
                if ($existingSub) {
                    // Do not steal an existing subcategory from another parent unless it already belongs here.
                    if ((int) $existingSub->parent_id === (int) $parent->id || $existingSub->parent_id === null) {
                        $existingSub->fill($subPayload);
                        $existingSub->save();
                    }
                    continue;
                }

                Category::create($subPayload);
            }
        }
    }

    private function parentCategories(): array
    {
        return [
            [
                'name' => 'Vehicles',
                'slug' => 'vehicles',
                'icon' => 'Car',
                'description' => 'Cars, motorcycles, trucks, boats, and vehicle parts & accessories',
            ],
            [
                'name' => 'Property',
                'slug' => 'property',
                'icon' => 'Home',
                'description' => 'Apartments, houses, lands, commercial property, and real estate services',
            ],
            [
                'name' => 'Mobile Phones & Tablets',
                'slug' => 'mobile-phones',
                'icon' => 'Smartphone',
                'description' => 'Smartphones, tablets, smartwatches, and accessories',
            ],
            [
                'name' => 'Electronics',
                'slug' => 'electronics',
                'icon' => 'Monitor',
                'description' => 'TVs, computers, audio, cameras, gaming, and smart home devices',
            ],
            [
                'name' => 'Home & Furniture',
                'slug' => 'home-furniture',
                'icon' => 'Sofa',
                'description' => 'Furniture, home decor, kitchen and household appliances',
            ],
            [
                'name' => 'Fashion & Beauty',
                'slug' => 'fashion',
                'icon' => 'Shirt',
                'description' => 'Clothing, shoes, bags, jewelry, and fashion accessories',
            ],
            [
                'name' => 'Jobs',
                'slug' => 'jobs',
                'icon' => 'Briefcase',
                'description' => 'Job listings across industries including tech, healthcare, finance, and more',
            ],
            [
                'name' => 'Services',
                'slug' => 'services',
                'icon' => 'Wrench',
                'description' => 'Professional services including cleaning, repairs, digital, and event planning',
            ],
            [
                'name' => 'Health & Beauty',
                'slug' => 'health-beauty',
                'icon' => 'Heart',
                'description' => 'Skincare, makeup, hair products, fragrances, supplements, and wellness',
            ],
            [
                'name' => 'Agriculture & Food',
                'slug' => 'agriculture-food',
                'icon' => 'Sprout',
                'description' => 'Farm produce, livestock, agricultural equipment, food and groceries',
                'subcategories' => [
                    ['name' => 'Farm Produce', 'slug' => 'farm-produce', 'icon' => 'Sprout'],
                    ['name' => 'Livestock & Poultry', 'slug' => 'livestock-poultry', 'icon' => 'Sprout'],
                    ['name' => 'Farm Equipment', 'slug' => 'farm-equipment', 'icon' => 'Wrench'],
                    ['name' => 'Seeds & Seedlings', 'slug' => 'seeds-seedlings', 'icon' => 'Sprout'],
                    ['name' => 'Agro Chemicals', 'slug' => 'agro-chemicals', 'icon' => 'Sprout'],
                    ['name' => 'Food & Groceries', 'slug' => 'food-groceries', 'icon' => 'ShoppingBag'],
                    ['name' => 'Beverages', 'slug' => 'beverages', 'icon' => 'Coffee'],
                    ['name' => 'Packaged Food', 'slug' => 'packaged-food', 'icon' => 'ShoppingBag'],
                    ['name' => 'Fish & Seafood', 'slug' => 'fish-seafood', 'icon' => 'Fish'],
                    ['name' => 'Agricultural Services', 'slug' => 'agricultural-services', 'icon' => 'Wrench'],
                ],
            ],
            [
                'name' => 'Commercial Equipment & Tools',
                'slug' => 'commercial-equipment-tools',
                'icon' => 'Wrench',
                'description' => 'Industrial machinery, business equipment, tools, and commercial supplies',
                'subcategories' => [
                    ['name' => 'Industrial Machinery', 'slug' => 'industrial-machinery', 'icon' => 'Wrench'],
                    ['name' => 'Construction Equipment', 'slug' => 'construction-equipment', 'icon' => 'Wrench'],
                    ['name' => 'Power Tools', 'slug' => 'power-tools', 'icon' => 'Wrench'],
                    ['name' => 'Hand Tools', 'slug' => 'hand-tools', 'icon' => 'Wrench'],
                    ['name' => 'Restaurant Equipment', 'slug' => 'restaurant-equipment', 'icon' => 'Coffee'],
                    ['name' => 'Shop Equipment', 'slug' => 'shop-equipment', 'icon' => 'Building'],
                    ['name' => 'Medical Equipment', 'slug' => 'medical-equipment', 'icon' => 'Heart'],
                    ['name' => 'Printing Equipment', 'slug' => 'printing-equipment', 'icon' => 'Printer'],
                    ['name' => 'Office Equipment', 'slug' => 'office-equipment', 'icon' => 'Briefcase'],
                    ['name' => 'Safety Equipment', 'slug' => 'safety-equipment', 'icon' => 'Shield'],
                ],
            ],
            [
                'name' => 'Sports & Outdoors',
                'slug' => 'sports',
                'icon' => 'Dumbbell',
                'description' => 'Gym equipment, bicycles, camping gear, sporting goods, and outdoor recreation',
            ],
            [
                'name' => 'Baby & Kids',
                'slug' => 'baby-kids',
                'icon' => 'Baby',
                'description' => 'Baby and kids clothing, toys, gear, furniture, and accessories',
            ],
            [
                'name' => 'Animals & Pets',
                'slug' => 'pets',
                'icon' => 'Dog',
                'description' => 'Dogs, cats, birds, fish, pet supplies, and veterinary services',
            ],
            [
                'name' => 'Education & Learning',
                'slug' => 'education-learning',
                'icon' => 'Book',
                'description' => 'Books, courses, tutoring, educational materials, and training services',
                'subcategories' => [
                    ['name' => 'Books & Textbooks', 'slug' => 'books-textbooks', 'icon' => 'Book'],
                    ['name' => 'Online Courses', 'slug' => 'online-courses', 'icon' => 'Monitor'],
                    ['name' => 'Tutoring Services', 'slug' => 'tutoring-services', 'icon' => 'Book'],
                    ['name' => 'Educational Materials', 'slug' => 'educational-materials', 'icon' => 'Book'],
                    ['name' => 'School Supplies', 'slug' => 'school-supplies-edu', 'icon' => 'Book'],
                    ['name' => 'Musical Instruments', 'slug' => 'musical-instruments', 'icon' => 'Music'],
                    ['name' => 'Professional Training', 'slug' => 'professional-training', 'icon' => 'Briefcase'],
                    ['name' => 'Language Learning', 'slug' => 'language-learning', 'icon' => 'Book'],
                    ['name' => 'Exam Preparation', 'slug' => 'exam-preparation', 'icon' => 'Book'],
                    ['name' => 'Stationery', 'slug' => 'stationery', 'icon' => 'Book'],
                ],
            ],
            [
                'name' => 'Hobbies, Arts & Entertainment',
                'slug' => 'hobbies-arts-entertainment',
                'icon' => 'Palette',
                'description' => 'Art supplies, musical items, games, collectibles, and entertainment',
                'subcategories' => [
                    ['name' => 'Art & Craft Supplies', 'slug' => 'art-craft-supplies', 'icon' => 'Palette'],
                    ['name' => 'Musical Equipment', 'slug' => 'musical-equipment', 'icon' => 'Music'],
                    ['name' => 'Books & Magazines', 'slug' => 'books-magazines', 'icon' => 'Book'],
                    ['name' => 'Board Games & Puzzles', 'slug' => 'board-games-puzzles', 'icon' => 'Gamepad'],
                    ['name' => 'Collectibles', 'slug' => 'collectibles', 'icon' => 'Gem'],
                    ['name' => 'Photography & Videography', 'slug' => 'photography-videography', 'icon' => 'Camera'],
                    ['name' => 'Party & Events', 'slug' => 'party-events', 'icon' => 'Sparkles'],
                    ['name' => 'Camping & Outdoor Hobbies', 'slug' => 'camping-outdoor-hobbies', 'icon' => 'Tent'],
                    ['name' => 'Tickets & Vouchers', 'slug' => 'tickets-vouchers', 'icon' => 'Ticket'],
                    ['name' => 'Movies, Music & Games', 'slug' => 'movies-music-games', 'icon' => 'Gamepad'],
                ],
            ],
        ];
    }
}
