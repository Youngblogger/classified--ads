export interface CategoryItem {
  id: number;
  name: string;
  slug: string;
  icon: string;
  imageSuggestion?: string;
  children: SubcategoryItem[];
}

export interface SubcategoryItem {
  id: number;
  name: string;
  slug: string;
  imageSuggestion?: string;
}

// Keep this aligned with the 16 active parent categories returned by the Laravel API.
// The API (/api/categories) is the primary source of truth for live category data.
export const CATEGORIES: CategoryItem[] = [
  {
    id: 1, name: 'Vehicles', slug: 'vehicles', icon: 'Car', imageSuggestion: 'vehicles',
    children: [
      { id: 101, name: 'Cars', slug: 'cars', imageSuggestion: 'vehicles' },
      { id: 102, name: 'Motorcycles', slug: 'motorcycles', imageSuggestion: 'vehicles' },
      { id: 103, name: 'Trucks & Trailers', slug: 'trucks-trailers', imageSuggestion: 'vehicles' },
      { id: 104, name: 'Vehicle Parts', slug: 'vehicle-parts', imageSuggestion: 'vehicles' },
    ],
  },
  {
    id: 2, name: 'Property', slug: 'property', icon: 'Home', imageSuggestion: 'property',
    children: [
      { id: 201, name: 'Apartments for Rent', slug: 'apartments-rent', imageSuggestion: 'property' },
      { id: 202, name: 'Apartments for Sale', slug: 'apartments-sale', imageSuggestion: 'property' },
      { id: 203, name: 'Houses for Rent', slug: 'houses-rent', imageSuggestion: 'property' },
      { id: 204, name: 'Land & Plots', slug: 'land-plots', imageSuggestion: 'property' },
    ],
  },
  {
    id: 3, name: 'Mobile Phones & Tablets', slug: 'mobile-phones', icon: 'Smartphone', imageSuggestion: 'mobile-phones',
    children: [
      { id: 301, name: 'Smartphones', slug: 'smartphones', imageSuggestion: 'mobile-phones' },
      { id: 302, name: 'Tablets', slug: 'tablets', imageSuggestion: 'mobile-phones' },
      { id: 303, name: 'Smartwatches', slug: 'smartwatches', imageSuggestion: 'mobile-phones' },
      { id: 304, name: 'Phone Accessories', slug: 'phone-accessories', imageSuggestion: 'mobile-phones' },
    ],
  },
  {
    id: 4, name: 'Electronics', slug: 'electronics', icon: 'Monitor', imageSuggestion: 'electronics',
    children: [
      { id: 401, name: 'Laptops', slug: 'laptops', imageSuggestion: 'electronics' },
      { id: 402, name: 'Televisions', slug: 'tvs', imageSuggestion: 'electronics' },
      { id: 403, name: 'Cameras', slug: 'cameras', imageSuggestion: 'electronics' },
      { id: 404, name: 'Audio & Speakers', slug: 'speakers', imageSuggestion: 'electronics' },
    ],
  },
  {
    id: 5, name: 'Home & Furniture', slug: 'home-furniture', icon: 'Sofa', imageSuggestion: 'home-furniture',
    children: [
      { id: 501, name: 'Furniture', slug: 'furniture', imageSuggestion: 'home-furniture' },
      { id: 502, name: 'Home Decor', slug: 'home-decor', imageSuggestion: 'home-furniture' },
      { id: 503, name: 'Kitchen Appliances', slug: 'kitchen-appliances', imageSuggestion: 'home-furniture' },
      { id: 504, name: 'Bedding', slug: 'bedding', imageSuggestion: 'home-furniture' },
    ],
  },
  {
    id: 6, name: 'Fashion & Beauty', slug: 'fashion', icon: 'Shirt', imageSuggestion: 'fashion',
    children: [
      { id: 601, name: "Men's Clothing", slug: 'men-clothing', imageSuggestion: 'fashion' },
      { id: 602, name: "Women's Clothing", slug: 'women-clothing', imageSuggestion: 'fashion' },
      { id: 603, name: 'Shoes', slug: 'shoes', imageSuggestion: 'fashion' },
      { id: 604, name: 'Bags', slug: 'bags', imageSuggestion: 'fashion' },
    ],
  },
  {
    id: 7, name: 'Jobs', slug: 'jobs', icon: 'Briefcase', imageSuggestion: 'jobs',
    children: [
      { id: 701, name: 'Full-time Jobs', slug: 'full-time-jobs', imageSuggestion: 'jobs' },
      { id: 702, name: 'Part-time Jobs', slug: 'part-time-jobs', imageSuggestion: 'jobs' },
      { id: 703, name: 'Remote Jobs', slug: 'remote-jobs', imageSuggestion: 'jobs' },
      { id: 704, name: 'Internships', slug: 'internship-jobs', imageSuggestion: 'jobs' },
    ],
  },
  {
    id: 8, name: 'Services', slug: 'services', icon: 'Wrench', imageSuggestion: 'services',
    children: [
      { id: 801, name: 'Cleaning Services', slug: 'cleaning-services', imageSuggestion: 'services' },
      { id: 802, name: 'Repair Services', slug: 'repair-services', imageSuggestion: 'services' },
      { id: 803, name: 'Moving Services', slug: 'moving-services', imageSuggestion: 'services' },
      { id: 804, name: 'Event Planning', slug: 'event-planning', imageSuggestion: 'services' },
    ],
  },
  {
    id: 9, name: 'Health & Beauty', slug: 'health-beauty', icon: 'Heart', imageSuggestion: 'health-beauty',
    children: [
      { id: 901, name: 'Skincare', slug: 'skincare', imageSuggestion: 'health-beauty' },
      { id: 902, name: 'Hair Products', slug: 'haircare', imageSuggestion: 'health-beauty' },
      { id: 903, name: 'Makeup', slug: 'makeup', imageSuggestion: 'health-beauty' },
      { id: 904, name: 'Fragrances', slug: 'fragrances', imageSuggestion: 'health-beauty' },
    ],
  },
  {
    id: 10, name: 'Agriculture & Food', slug: 'agriculture-food', icon: 'Sprout', imageSuggestion: 'agriculture-food',
    children: [
      { id: 1001, name: 'Farm Produce', slug: 'farm-produce', imageSuggestion: 'agriculture-food' },
      { id: 1002, name: 'Livestock & Poultry', slug: 'livestock-poultry', imageSuggestion: 'agriculture-food' },
      { id: 1003, name: 'Farm Equipment', slug: 'farm-equipment', imageSuggestion: 'agriculture-food' },
      { id: 1004, name: 'Food & Groceries', slug: 'food-groceries', imageSuggestion: 'agriculture-food' },
    ],
  },
  {
    id: 11, name: 'Commercial Equipment & Tools', slug: 'commercial-equipment-tools', icon: 'Wrench', imageSuggestion: 'commercial-equipment-tools',
    children: [
      { id: 1101, name: 'Industrial Machinery', slug: 'industrial-machinery', imageSuggestion: 'commercial-equipment-tools' },
      { id: 1102, name: 'Construction Equipment', slug: 'construction-equipment', imageSuggestion: 'commercial-equipment-tools' },
      { id: 1103, name: 'Power Tools', slug: 'power-tools', imageSuggestion: 'commercial-equipment-tools' },
      { id: 1104, name: 'Office Equipment', slug: 'office-equipment', imageSuggestion: 'commercial-equipment-tools' },
    ],
  },
  {
    id: 12, name: 'Sports & Outdoors', slug: 'sports', icon: 'Dumbbell', imageSuggestion: 'sports',
    children: [
      { id: 1201, name: 'Gym Equipment', slug: 'gym-equipment', imageSuggestion: 'sports' },
      { id: 1202, name: 'Bicycles', slug: 'bicycles', imageSuggestion: 'sports' },
      { id: 1203, name: 'Camping Gear', slug: 'camping-gear', imageSuggestion: 'sports' },
      { id: 1204, name: 'Football Equipment', slug: 'football-equipment', imageSuggestion: 'sports' },
    ],
  },
  {
    id: 13, name: 'Baby & Kids', slug: 'baby-kids', icon: 'Baby', imageSuggestion: 'baby-kids',
    children: [
      { id: 1301, name: 'Baby Clothing', slug: 'baby-clothing', imageSuggestion: 'baby-kids' },
      { id: 1302, name: 'Toys', slug: 'toys', imageSuggestion: 'baby-kids' },
      { id: 1303, name: 'Strollers', slug: 'strollers', imageSuggestion: 'baby-kids' },
      { id: 1304, name: 'Kids Accessories', slug: 'kids-accessories', imageSuggestion: 'baby-kids' },
    ],
  },
  {
    id: 14, name: 'Animals & Pets', slug: 'pets', icon: 'Dog', imageSuggestion: 'pets',
    children: [
      { id: 1401, name: 'Dogs', slug: 'dogs', imageSuggestion: 'pets' },
      { id: 1402, name: 'Cats', slug: 'cats', imageSuggestion: 'pets' },
      { id: 1403, name: 'Pet Accessories', slug: 'pet-accessories', imageSuggestion: 'pets' },
      { id: 1404, name: 'Pet Food', slug: 'pet-food', imageSuggestion: 'pets' },
    ],
  },
  {
    id: 15, name: 'Education & Learning', slug: 'education-learning', icon: 'Book', imageSuggestion: 'education-learning',
    children: [
      { id: 1501, name: 'Books & Textbooks', slug: 'books-textbooks', imageSuggestion: 'education-learning' },
      { id: 1502, name: 'Online Courses', slug: 'online-courses', imageSuggestion: 'education-learning' },
      { id: 1503, name: 'Tutoring Services', slug: 'tutoring-services', imageSuggestion: 'education-learning' },
      { id: 1504, name: 'Educational Materials', slug: 'educational-materials', imageSuggestion: 'education-learning' },
    ],
  },
  {
    id: 16, name: 'Hobbies, Arts & Entertainment', slug: 'hobbies-arts-entertainment', icon: 'Palette', imageSuggestion: 'hobbies-arts-entertainment',
    children: [
      { id: 1601, name: 'Art & Craft Supplies', slug: 'art-craft-supplies', imageSuggestion: 'hobbies-arts-entertainment' },
      { id: 1602, name: 'Musical Instruments', slug: 'musical-instruments', imageSuggestion: 'hobbies-arts-entertainment' },
      { id: 1603, name: 'Board Games & Puzzles', slug: 'board-games-puzzles', imageSuggestion: 'hobbies-arts-entertainment' },
      { id: 1604, name: 'Collectibles', slug: 'collectibles', imageSuggestion: 'hobbies-arts-entertainment' },
    ],
  },
];
