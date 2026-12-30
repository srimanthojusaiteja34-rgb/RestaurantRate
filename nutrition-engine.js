"use strict";

/* ================================================================
   DineFlow — Backend Food Nutrition Analyzer Engine
   3-tier pipeline (zero keys required; keys strictly server-side):
     1. Explicit owner recipe (weighted calculation from composition DB)
     2. Optional Gemini AI ingredient detection (GEMINI_API_KEY)
     3. Optional USDA FoodData Central lookup (USDA_FDC_API_KEY)
     4. Built-in Indian & global food composition reference database
   Every name-based or generic estimate is honestly flagged "estimated"
   with a recipe-dependent disclaimer.
   ================================================================ */

const ALLERGEN_LIST = [
  "Milk",
  "Eggs",
  "Peanuts",
  "Tree Nuts",
  "Soy",
  "Gluten",
  "Fish",
  "Shellfish",
  "Sesame"
];

// Per 100g (or 100ml ≈ 100g for common beverages/milk/oils) generic composition reference.
// Values are representative reference figures (IFCT/USDA standard ranges), NOT lab assays.
const INGREDIENTS_DB = {
  // Dairy & Alternatives
  "milk": { name: "Milk", cal: 62, sugar: 4.9, protein: 3.3, fat: 3.3, satFat: 2.0, carbs: 4.8, fiber: 0, sodium: 44, allergens: ["Milk"], unit: "ml" },
  "cream": { name: "Cream", cal: 292, sugar: 3.0, protein: 2.4, fat: 30.0, satFat: 18.6, carbs: 3.0, fiber: 0, sodium: 34, allergens: ["Milk"], unit: "g" },
  "butter": { name: "Butter", cal: 717, sugar: 0.1, protein: 0.9, fat: 81.1, satFat: 51.4, carbs: 0.1, fiber: 0, sodium: 11, allergens: ["Milk"], unit: "g" },
  "ghee": { name: "Ghee", cal: 900, sugar: 0, protein: 0, fat: 99.5, satFat: 62.0, carbs: 0, fiber: 0, sodium: 0, allergens: ["Milk"], unit: "g" },
  "paneer": { name: "Paneer", cal: 265, sugar: 1.2, protein: 18.3, fat: 20.8, satFat: 13.1, carbs: 3.4, fiber: 0, sodium: 22, allergens: ["Milk"], unit: "g" },
  "yogurt": { name: "Yogurt / Curd", cal: 61, sugar: 4.7, protein: 3.5, fat: 3.3, satFat: 2.1, carbs: 4.7, fiber: 0, sodium: 46, allergens: ["Milk"], unit: "g" },
  "cheese": { name: "Cheese", cal: 356, sugar: 0.5, protein: 22.0, fat: 28.0, satFat: 17.5, carbs: 2.2, fiber: 0, sodium: 620, allergens: ["Milk"], unit: "g" },
  "mozzarella": { name: "Mozzarella Cheese", cal: 280, sugar: 1.0, protein: 22.2, fat: 20.0, satFat: 12.5, carbs: 2.2, fiber: 0, sodium: 486, allergens: ["Milk"], unit: "g" },
  "condensed milk": { name: "Condensed Milk", cal: 321, sugar: 54.4, protein: 7.9, fat: 8.7, satFat: 5.5, carbs: 54.4, fiber: 0, sodium: 127, allergens: ["Milk"], unit: "g" },
  "milk powder": { name: "Milk Powder", cal: 496, sugar: 38.4, protein: 26.3, fat: 26.7, satFat: 16.7, carbs: 38.4, fiber: 0, sodium: 371, allergens: ["Milk"], unit: "g" },
  "khoya": { name: "Khoya / Mawa", cal: 389, sugar: 20.0, protein: 14.6, fat: 27.0, satFat: 16.8, carbs: 20.0, fiber: 0, sodium: 180, allergens: ["Milk"], unit: "g" },
  "ice cream": { name: "Ice Cream Base", cal: 207, sugar: 21.2, protein: 3.5, fat: 11.0, satFat: 6.8, carbs: 23.6, fiber: 0.7, sodium: 80, allergens: ["Milk"], unit: "g" },
  "coconut milk": { name: "Coconut Milk", cal: 197, sugar: 2.8, protein: 2.0, fat: 21.3, satFat: 18.9, carbs: 2.8, fiber: 0, sodium: 13, allergens: ["Tree Nuts"], unit: "ml" },

  // Proteins (Meat, Seafood, Eggs, Legumes)
  "chicken": { name: "Chicken", cal: 165, sugar: 0, protein: 31.0, fat: 3.6, satFat: 1.0, carbs: 0, fiber: 0, sodium: 74, allergens: [], unit: "g" },
  "chicken thigh": { name: "Chicken (bone-in/thigh)", cal: 209, sugar: 0, protein: 26.0, fat: 10.9, satFat: 3.0, carbs: 0, fiber: 0, sodium: 84, allergens: [], unit: "g" },
  "mutton": { name: "Mutton / Lamb", cal: 258, sugar: 0, protein: 25.0, fat: 17.0, satFat: 7.4, carbs: 0, fiber: 0, sodium: 72, allergens: [], unit: "g" },
  "fish": { name: "Fish Fillet", cal: 142, sugar: 0, protein: 21.0, fat: 6.0, satFat: 1.5, carbs: 0, fiber: 0, sodium: 65, allergens: ["Fish"], unit: "g" },
  "prawns": { name: "Prawns / Shrimp", cal: 99, sugar: 0, protein: 24.0, fat: 0.3, satFat: 0.1, carbs: 0.2, fiber: 0, sodium: 111, allergens: ["Shellfish"], unit: "g" },
  "egg": { name: "Egg", cal: 155, sugar: 1.1, protein: 12.6, fat: 10.6, satFat: 3.3, carbs: 1.1, fiber: 0, sodium: 124, allergens: ["Eggs"], unit: "g" },
  "black lentils": { name: "Black Lentils (Urad Dal)", cal: 341, sugar: 2.0, protein: 24.0, fat: 1.4, satFat: 0.2, carbs: 59.0, fiber: 18.0, sodium: 38, allergens: [], unit: "g" },
  "lentils": { name: "Lentils (Dal)", cal: 116, sugar: 1.8, protein: 9.0, fat: 0.4, satFat: 0.1, carbs: 20.1, fiber: 7.9, sodium: 2, allergens: [], unit: "g" },
  "chickpeas": { name: "Chickpeas (Chana)", cal: 164, sugar: 4.8, protein: 8.9, fat: 2.6, satFat: 0.3, carbs: 27.4, fiber: 7.6, sodium: 7, allergens: [], unit: "g" },
  "kidney beans": { name: "Kidney Beans (Rajma)", cal: 127, sugar: 0.3, protein: 8.7, fat: 0.5, satFat: 0.1, carbs: 22.8, fiber: 6.4, sodium: 2, allergens: [], unit: "g" },
  "tofu": { name: "Tofu", cal: 76, sugar: 0.6, protein: 8.1, fat: 4.8, satFat: 0.7, carbs: 1.9, fiber: 0.3, sodium: 7, allergens: ["Soy"], unit: "g" },
  "soy chunks": { name: "Soy Chunks", cal: 345, sugar: 6.0, protein: 52.0, fat: 0.5, satFat: 0.1, carbs: 33.0, fiber: 13.0, sodium: 10, allergens: ["Soy"], unit: "g" },
  "green peas": { name: "Green Peas", cal: 81, sugar: 5.7, protein: 5.4, fat: 0.4, satFat: 0.1, carbs: 14.5, fiber: 5.7, sodium: 5, allergens: [], unit: "g" },

  // Grains, Flours & Breads
  "basmati rice": { name: "Basmati Rice (cooked)", cal: 130, sugar: 0.1, protein: 2.7, fat: 0.3, satFat: 0.1, carbs: 28.2, fiber: 0.4, sodium: 2, allergens: [], unit: "g" },
  "rice": { name: "Rice (cooked)", cal: 130, sugar: 0.1, protein: 2.7, fat: 0.3, satFat: 0.1, carbs: 28.2, fiber: 0.4, sodium: 1, allergens: [], unit: "g" },
  "rice flour": { name: "Rice & Lentil Batter", cal: 136, sugar: 0.4, protein: 3.9, fat: 0.7, satFat: 0.1, carbs: 28.0, fiber: 1.2, sodium: 190, allergens: [], unit: "g" },
  "wheat flour": { name: "Wheat Flour (Atta/Maida)", cal: 364, sugar: 0.4, protein: 10.3, fat: 1.0, satFat: 0.2, carbs: 76.3, fiber: 2.7, sodium: 2, allergens: ["Gluten"], unit: "g" },
  "maida": { name: "Refined Wheat Flour (Maida)", cal: 364, sugar: 0.3, protein: 10.3, fat: 1.0, satFat: 0.2, carbs: 76.3, fiber: 2.7, sodium: 2, allergens: ["Gluten"], unit: "g" },
  "bread": { name: "Bread / Bun", cal: 265, sugar: 5.0, protein: 9.0, fat: 3.2, satFat: 0.7, carbs: 49.0, fiber: 2.7, sodium: 490, allergens: ["Gluten"], unit: "g" },
  "noodles": { name: "Noodles (cooked)", cal: 138, sugar: 0.6, protein: 4.5, fat: 2.1, satFat: 0.4, carbs: 25.0, fiber: 1.2, sodium: 16, allergens: ["Gluten"], unit: "g" },
  "pasta": { name: "Pasta (cooked)", cal: 158, sugar: 0.6, protein: 5.8, fat: 0.9, satFat: 0.2, carbs: 30.9, fiber: 1.8, sodium: 1, allergens: ["Gluten"], unit: "g" },
  "cornflour": { name: "Cornstarch / Cornflour", cal: 381, sugar: 0, protein: 0.3, fat: 0.1, satFat: 0, carbs: 91.3, fiber: 0.9, sodium: 9, allergens: [], unit: "g" },
  "besan": { name: "Gram Flour (Besan)", cal: 387, sugar: 10.8, protein: 22.4, fat: 6.7, satFat: 0.7, carbs: 57.8, fiber: 10.8, sodium: 64, allergens: [], unit: "g" },
  "breadcrumbs": { name: "Breadcrumbs", cal: 395, sugar: 6.2, protein: 13.4, fat: 5.3, satFat: 1.2, carbs: 72.0, fiber: 4.5, sodium: 732, allergens: ["Gluten"], unit: "g" },
  "semolina": { name: "Semolina (Rava/Sooji)", cal: 360, sugar: 0.5, protein: 12.7, fat: 1.1, satFat: 0.2, carbs: 72.8, fiber: 3.9, sodium: 1, allergens: ["Gluten"], unit: "g" },
  "oats": { name: "Oats", cal: 389, sugar: 0.9, protein: 16.9, fat: 6.9, satFat: 1.2, carbs: 66.3, fiber: 10.6, sodium: 2, allergens: ["Gluten"], unit: "g" },

  // Vegetables & Herbs
  "potato": { name: "Potato", cal: 77, sugar: 0.8, protein: 2.0, fat: 0.1, satFat: 0, carbs: 17.5, fiber: 2.2, sodium: 6, allergens: [], unit: "g" },
  "onion": { name: "Onion", cal: 40, sugar: 4.2, protein: 1.1, fat: 0.1, satFat: 0, carbs: 9.3, fiber: 1.7, sodium: 4, allergens: [], unit: "g" },
  "tomato": { name: "Tomato / Puree", cal: 24, sugar: 3.2, protein: 1.1, fat: 0.2, satFat: 0, carbs: 5.1, fiber: 1.2, sodium: 12, allergens: [], unit: "g" },
  "spinach": { name: "Spinach", cal: 23, sugar: 0.4, protein: 2.9, fat: 0.4, satFat: 0.1, carbs: 3.6, fiber: 2.2, sodium: 79, allergens: [], unit: "g" },
  "capsicum": { name: "Bell Pepper / Capsicum", cal: 31, sugar: 4.2, protein: 1.0, fat: 0.3, satFat: 0, carbs: 6.0, fiber: 2.1, sodium: 4, allergens: [], unit: "g" },
  "carrot": { name: "Carrot", cal: 41, sugar: 4.7, protein: 0.9, fat: 0.2, satFat: 0, carbs: 9.6, fiber: 2.8, sodium: 69, allergens: [], unit: "g" },
  "cabbage": { name: "Cabbage", cal: 25, sugar: 3.2, protein: 1.3, fat: 0.1, satFat: 0, carbs: 5.8, fiber: 2.5, sodium: 18, allergens: [], unit: "g" },
  "cauliflower": { name: "Cauliflower", cal: 25, sugar: 1.9, protein: 1.9, fat: 0.3, satFat: 0.1, carbs: 5.0, fiber: 2.0, sodium: 30, allergens: [], unit: "g" },
  "corn": { name: "Sweet Corn", cal: 86, sugar: 6.3, protein: 3.3, fat: 1.4, satFat: 0.2, carbs: 18.7, fiber: 2.0, sodium: 15, allergens: [], unit: "g" },
  "mushroom": { name: "Mushrooms", cal: 22, sugar: 2.0, protein: 3.1, fat: 0.3, satFat: 0, carbs: 3.3, fiber: 1.0, sodium: 5, allergens: [], unit: "g" },
  "cucumber": { name: "Cucumber", cal: 15, sugar: 1.7, protein: 0.7, fat: 0.1, satFat: 0, carbs: 3.6, fiber: 0.5, sodium: 2, allergens: [], unit: "g" },
  "lettuce": { name: "Lettuce / Greens", cal: 15, sugar: 0.8, protein: 1.4, fat: 0.2, satFat: 0, carbs: 2.9, fiber: 1.3, sodium: 28, allergens: [], unit: "g" },
  "beans": { name: "Green Beans", cal: 31, sugar: 3.3, protein: 1.8, fat: 0.2, satFat: 0, carbs: 7.0, fiber: 2.7, sodium: 6, allergens: [], unit: "g" },
  "garlic": { name: "Garlic", cal: 149, sugar: 1.0, protein: 6.4, fat: 0.5, satFat: 0.1, carbs: 33.1, fiber: 2.1, sodium: 17, allergens: [], unit: "g" },
  "ginger": { name: "Ginger", cal: 80, sugar: 1.7, protein: 1.8, fat: 0.8, satFat: 0.2, carbs: 17.8, fiber: 2.0, sodium: 13, allergens: [], unit: "g" },
  "green chili": { name: "Green Chili", cal: 40, sugar: 5.1, protein: 2.0, fat: 0.2, satFat: 0, carbs: 9.5, fiber: 1.5, sodium: 7, allergens: [], unit: "g" },
  "coriander": { name: "Fresh Herbs / Coriander", cal: 23, sugar: 0.9, protein: 2.1, fat: 0.5, satFat: 0, carbs: 3.7, fiber: 2.8, sodium: 46, allergens: [], unit: "g" },
  "mint": { name: "Mint Leaves", cal: 44, sugar: 0, protein: 3.3, fat: 0.7, satFat: 0.2, carbs: 8.4, fiber: 6.8, sodium: 30, allergens: [], unit: "g" },
  "lemon": { name: "Lemon Juice", cal: 22, sugar: 2.5, protein: 0.4, fat: 0.2, satFat: 0, carbs: 6.9, fiber: 0.3, sodium: 1, allergens: [], unit: "ml" },
  "coconut": { name: "Grated Coconut", cal: 354, sugar: 6.2, protein: 3.3, fat: 33.5, satFat: 29.7, carbs: 15.2, fiber: 9.0, sodium: 20, allergens: ["Tree Nuts"], unit: "g" },

  // Fruits & Juices
  "mango": { name: "Mango Pulp", cal: 60, sugar: 13.7, protein: 0.8, fat: 0.4, satFat: 0.1, carbs: 15.0, fiber: 1.6, sodium: 1, allergens: [], unit: "g" },
  "orange juice": { name: "Orange Juice", cal: 45, sugar: 8.4, protein: 0.7, fat: 0.2, satFat: 0, carbs: 10.4, fiber: 0.2, sodium: 1, allergens: [], unit: "ml" },
  "watermelon": { name: "Watermelon", cal: 30, sugar: 6.2, protein: 0.6, fat: 0.2, satFat: 0, carbs: 7.6, fiber: 0.4, sodium: 1, allergens: [], unit: "g" },
  "banana": { name: "Banana", cal: 89, sugar: 12.2, protein: 1.1, fat: 0.3, satFat: 0.1, carbs: 22.8, fiber: 2.6, sodium: 1, allergens: [], unit: "g" },
  "apple": { name: "Apple", cal: 52, sugar: 10.4, protein: 0.3, fat: 0.2, satFat: 0, carbs: 13.8, fiber: 2.4, sodium: 1, allergens: [], unit: "g" },
  "strawberry": { name: "Strawberry", cal: 32, sugar: 4.9, protein: 0.7, fat: 0.3, satFat: 0, carbs: 7.7, fiber: 2.0, sodium: 1, allergens: [], unit: "g" },

  // Oils, Sweeteners, Nuts & Seeds
  "oil": { name: "Cooking Oil", cal: 884, sugar: 0, protein: 0, fat: 100.0, satFat: 14.0, carbs: 0, fiber: 0, sodium: 0, allergens: [], unit: "ml" },
  "sugar": { name: "Sugar", cal: 387, sugar: 99.8, protein: 0, fat: 0, satFat: 0, carbs: 99.8, fiber: 0, sodium: 1, allergens: [], unit: "g" },
  "jaggery": { name: "Jaggery / Gur", cal: 383, sugar: 96.0, protein: 0.4, fat: 0.1, satFat: 0, carbs: 98.0, fiber: 0, sodium: 20, allergens: [], unit: "g" },
  "honey": { name: "Honey", cal: 304, sugar: 82.1, protein: 0.3, fat: 0, satFat: 0, carbs: 82.4, fiber: 0.2, sodium: 4, allergens: [], unit: "g" },
  "chocolate": { name: "Dark Chocolate", cal: 546, sugar: 47.0, protein: 4.9, fat: 31.3, satFat: 18.5, carbs: 61.2, fiber: 7.0, sodium: 24, allergens: ["Milk", "Soy"], unit: "g" },
  "cocoa": { name: "Cocoa Powder", cal: 228, sugar: 1.8, protein: 19.6, fat: 13.7, satFat: 8.1, carbs: 57.9, fiber: 33.2, sodium: 21, allergens: [], unit: "g" },
  "vanilla": { name: "Vanilla Extract", cal: 288, sugar: 12.7, protein: 0.1, fat: 0.1, satFat: 0, carbs: 12.7, fiber: 0, sodium: 9, allergens: [], unit: "g" },
  "cashew": { name: "Cashew Nuts", cal: 553, sugar: 5.9, protein: 18.2, fat: 43.9, satFat: 7.8, carbs: 30.2, fiber: 3.3, sodium: 12, allergens: ["Tree Nuts"], unit: "g" },
  "almonds": { name: "Almonds", cal: 579, sugar: 4.4, protein: 21.2, fat: 49.9, satFat: 3.8, carbs: 21.6, fiber: 12.5, sodium: 1, allergens: ["Tree Nuts"], unit: "g" },
  "peanuts": { name: "Peanuts", cal: 567, sugar: 4.7, protein: 25.8, fat: 49.2, satFat: 6.3, carbs: 16.1, fiber: 8.5, sodium: 18, allergens: ["Peanuts"], unit: "g" },
  "pistachio": { name: "Pistachios", cal: 560, sugar: 7.7, protein: 20.2, fat: 45.3, satFat: 5.9, carbs: 27.2, fiber: 10.6, sodium: 1, allergens: ["Tree Nuts"], unit: "g" },
  "walnut": { name: "Walnuts", cal: 654, sugar: 2.6, protein: 15.2, fat: 65.2, satFat: 6.1, carbs: 13.7, fiber: 6.7, sodium: 2, allergens: ["Tree Nuts"], unit: "g" },
  "sesame": { name: "Sesame Seeds", cal: 573, sugar: 0.3, protein: 17.7, fat: 49.7, satFat: 7.0, carbs: 23.4, fiber: 11.8, sodium: 11, allergens: ["Sesame"], unit: "g" },

  // Sauces, Spices, Beverages & Seasonings
  "soy sauce": { name: "Soy Sauce", cal: 53, sugar: 0.4, protein: 8.1, fat: 0.6, satFat: 0.1, carbs: 4.9, fiber: 0.8, sodium: 5493, allergens: ["Soy", "Gluten"], unit: "ml" },
  "chili sauce": { name: "Chili Sauce", cal: 93, sugar: 14.0, protein: 1.5, fat: 0.5, satFat: 0.1, carbs: 21.0, fiber: 1.0, sodium: 1200, allergens: [], unit: "g" },
  "ketchup": { name: "Tomato Ketchup", cal: 112, sugar: 22.8, protein: 1.0, fat: 0.1, satFat: 0, carbs: 25.8, fiber: 0.3, sodium: 907, allergens: [], unit: "g" },
  "mayonnaise": { name: "Mayonnaise", cal: 680, sugar: 0.6, protein: 1.0, fat: 75.0, satFat: 11.7, carbs: 0.6, fiber: 0, sodium: 635, allergens: ["Eggs"], unit: "g" },
  "spices": { name: "Indian Spices & Masala", cal: 280, sugar: 3.0, protein: 10.0, fat: 8.0, satFat: 1.0, carbs: 50.0, fiber: 22.0, sodium: 90, allergens: [], unit: "g" },
  "black pepper": { name: "Black Pepper", cal: 251, sugar: 0.6, protein: 10.4, fat: 3.3, satFat: 1.4, carbs: 64.0, fiber: 25.3, sodium: 20, allergens: [], unit: "g" },
  "salt": { name: "Salt", cal: 0, sugar: 0, protein: 0, fat: 0, satFat: 0, carbs: 0, fiber: 0, sodium: 38758, allergens: [], unit: "g" },
  "cardamom": { name: "Cardamom / Saffron", cal: 311, sugar: 0, protein: 10.8, fat: 6.7, satFat: 0.7, carbs: 68.5, fiber: 28.0, sodium: 18, allergens: [], unit: "g" },
  "water": { name: "Water", cal: 0, sugar: 0, protein: 0, fat: 0, satFat: 0, carbs: 0, fiber: 0, sodium: 4, allergens: [], unit: "ml" },
  "tea leaves": { name: "Tea Leaves", cal: 1, sugar: 0, protein: 0, fat: 0, satFat: 0, carbs: 0.3, fiber: 0, sodium: 3, allergens: [], unit: "g" },
  "coffee": { name: "Coffee", cal: 2, sugar: 0, protein: 0.1, fat: 0, satFat: 0, carbs: 0, fiber: 0, sodium: 2, allergens: [], unit: "g" },
  "cola": { name: "Carbonated Soft Drink", cal: 42, sugar: 10.6, protein: 0, fat: 0, satFat: 0, carbs: 10.6, fiber: 0, sodium: 4, allergens: [], unit: "ml" },
  "tamarind": { name: "Tamarind Pulp", cal: 239, sugar: 38.8, protein: 2.8, fat: 0.6, satFat: 0.3, carbs: 62.5, fiber: 5.1, sodium: 28, allergens: [], unit: "g" }
};

// Ingredient alias lookup for natural-language matching (owner inputs & Gemini output)
const INGREDIENT_ALIASES = [
  [/\b(full[- ]?cream milk|whole milk|toned milk|skim milk|dairy milk|milk)\b/i, "milk"],
  [/\b(heavy cream|whipping cream|fresh cream|malai|cream)\b/i, "cream"],
  [/\b(unsalted butter|salted butter|makkhan|butter)\b/i, "butter"],
  [/\b(clarified butter|desi ghee|ghee)\b/i, "ghee"],
  [/\b(cottage cheese|malai paneer|paneer)\b/i, "paneer"],
  [/\b(greek yogurt|dahi|curd|yogurt|buttermilk)\b/i, "yogurt"],
  [/\b(mozzarella)\b/i, "mozzarella"],
  [/\b(cheddar|parmesan|processed cheese|cream cheese|cheese)\b/i, "cheese"],
  [/\b(condensed milk|milkmaid)\b/i, "condensed milk"],
  [/\b(milk powder|skimmed milk powder)\b/i, "milk powder"],
  [/\b(khoya|mawa|khoa)\b/i, "khoya"],
  [/\b(ice ?cream)\b/i, "ice cream"],
  [/\b(coconut milk)\b/i, "coconut milk"],
  [/\b(chicken thigh|chicken drumstick|chicken leg|bone[- ]?in chicken)\b/i, "chicken thigh"],
  [/\b(chicken|murgh|poultry)\b/i, "chicken"],
  [/\b(mutton|lamb|goat|keema|gosht)\b/i, "mutton"],
  [/\b(prawn|prawns|shrimp|shrimps)\b/i, "prawns"],
  [/\b(fish|salmon|tuna|rohu|pomfret|seafood fillet)\b/i, "fish"],
  [/\b(egg|eggs|anda|egg white|egg yolk)\b/i, "egg"],
  [/\b(urad dal|black gram|black lentil|whole urad)\b/i, "black lentils"],
  [/\b(toor dal|moong dal|masoor dal|chana dal|yellow lentil|lentils?|dal)\b/i, "lentils"],
  [/\b(chickpea|chickpeas|kabuli chana|chole|chana)\b/i, "chickpeas"],
  [/\b(rajma|kidney bean|kidney beans)\b/i, "kidney beans"],
  [/\b(tofu|bean curd)\b/i, "tofu"],
  [/\b(soy chunk|soya chunk|soya|tvp)\b/i, "soy chunks"],
  [/\b(green pea|green peas|matar|peas)\b/i, "green peas"],
  [/\b(basmati|biryani rice|jeera rice)\b/i, "basmati rice"],
  [/\b(dosa batter|idli batter|rice batter)\b/i, "rice flour"],
  [/\b(cooked rice|steamed rice|fried rice|white rice|rice)\b/i, "rice"],
  [/\b(refined flour|all[- ]?purpose flour|maida|white flour)\b/i, "maida"],
  [/\b(whole wheat|wheat flour|atta|chapati flour|roti flour|wheat)\b/i, "wheat flour"],
  [/\b(breadcrumb|breadcrumbs|panko)\b/i, "breadcrumbs"],
  [/\b(burger bun|bun|bread|toast|pav)\b/i, "bread"],
  [/\b(noodle|noodles|hakka noodle|ramen|chowmein)\b/i, "noodles"],
  [/\b(pasta|penne|spaghetti|macaroni|fusilli)\b/i, "pasta"],
  [/\b(cornflour|corn ?starch)\b/i, "cornflour"],
  [/\b(besan|gram flour|chickpea flour)\b/i, "besan"],
  [/\b(semolina|rava|sooji|suji)\b/i, "semolina"],
  [/\b(oats?|oatmeal)\b/i, "oats"],
  [/\b(potato|potatoes|aloo|fries)\b/i, "potato"],
  [/\b(onion|onions|pyaz|shallot)\b/i, "onion"],
  [/\b(tomato|tomatoes|tomato puree|tamatar)\b/i, "tomato"],
  [/\b(spinach|palak|saag)\b/i, "spinach"],
  [/\b(capsicum|bell pepper|shimla mirch)\b/i, "capsicum"],
  [/\b(carrot|carrots|gajar)\b/i, "carrot"],
  [/\b(cabbage|patta gobhi)\b/i, "cabbage"],
  [/\b(cauliflower|gobi|gobhi)\b/i, "cauliflower"],
  [/\b(sweet corn|corn kernels?|corn)\b/i, "corn"],
  [/\b(mushroom|mushrooms|khumbi)\b/i, "mushroom"],
  [/\b(cucumber|kheera)\b/i, "cucumber"],
  [/\b(lettuce|salad greens|greens)\b/i, "lettuce"],
  [/\b(green beans|french beans|beans)\b/i, "beans"],
  [/\b(garlic|lehsun|lahsun)\b/i, "garlic"],
  [/\b(ginger|adrak)\b/i, "ginger"],
  [/\b(green chil+i|jalapeno|chil+ies)\b/i, "green chili"],
  [/\b(coriander|cilantro|dhania|parsley|curry leaves)\b/i, "coriander"],
  [/\b(mint|pudina)\b/i, "mint"],
  [/\b(lemon|lime|nimbu)\b/i, "lemon"],
  [/\b(coconut|nariyal)\b/i, "coconut"],
  [/\b(mango|aam)\b/i, "mango"],
  [/\b(orange juice|fresh orange|orange)\b/i, "orange juice"],
  [/\b(watermelon)\b/i, "watermelon"],
  [/\b(banana)\b/i, "banana"],
  [/\b(apple)\b/i, "apple"],
  [/\b(strawberry|strawberries|berry|berries)\b/i, "strawberry"],
  [/\b(vegetable oil|sunflower oil|olive oil|cooking oil|refined oil|mustard oil|oil)\b/i, "oil"],
  [/\b(brown sugar|icing sugar|powdered sugar|cane sugar|sugar syrup|sugar)\b/i, "sugar"],
  [/\b(jaggery|gur|bellam)\b/i, "jaggery"],
  [/\b(honey)\b/i, "honey"],
  [/\b(dark chocolate|milk chocolate|chocolate chip|chocolate)\b/i, "chocolate"],
  [/\b(cocoa)\b/i, "cocoa"],
  [/\b(vanilla)\b/i, "vanilla"],
  [/\b(cashew|cashews|kaju)\b/i, "cashew"],
  [/\b(almond|almonds|badam)\b/i, "almonds"],
  [/\b(peanut|peanuts|groundnut|moongphali)\b/i, "peanuts"],
  [/\b(pistachio|pistachios|pista)\b/i, "pistachio"],
  [/\b(walnut|walnuts|akhrot)\b/i, "walnut"],
  [/\b(sesame|til)\b/i, "sesame"],
  [/\b(soy sauce|soya sauce)\b/i, "soy sauce"],
  [/\b(chil+i sauce|schezwan|hot sauce|sriracha)\b/i, "chili sauce"],
  [/\b(ketchup|tomato sauce)\b/i, "ketchup"],
  [/\b(mayonnaise|mayo)\b/i, "mayonnaise"],
  [/\b(black pepper|peppercorns?|pepper)\b/i, "black pepper"],
  [/\b(table salt|sea salt|rock salt|salt)\b/i, "salt"],
  [/\b(cardamom|elaichi|saffron|kesar)\b/i, "cardamom"],
  [/\b(tamarind|imli)\b/i, "tamarind"],
  [/\b(tea leaves|chai patti|black tea|green tea|tea)\b/i, "tea leaves"],
  [/\b(espresso|coffee powder|instant coffee|coffee)\b/i, "coffee"],
  [/\b(cola|pepsi|coke|soft drink|soda|sprite|fanta|thums up)\b/i, "cola"],
  [/\b(water|ice)\b/i, "water"],
  [/\b(garam masala|biryani masala|masala|turmeric|cumin|spices?|spice mix|paprika|oregano|herbs?|seasoning|chutney)\b/i, "spices"]
];

// Generic dish recipe templates (quantities per serving, summed to approximate servingSizeGrams).
const RECIPE_TEMPLATES = [
  {
    match: /\b(chicken\s+manchurian|gobi\s+manchurian|veg\s+manchurian|manchurian)\b/i,
    label: "Manchurian (generic Indo-Chinese starter)",
    servingGrams: 220,
    ingredients: [
      { key: "chicken", qty: 110, unit: "g" },
      { key: "cornflour", qty: 24, unit: "g" },
      { key: "onion", qty: 25, unit: "g" },
      { key: "capsicum", qty: 20, unit: "g" },
      { key: "oil", qty: 18, unit: "ml" },
      { key: "soy sauce", qty: 10, unit: "ml" },
      { key: "chili sauce", qty: 8, unit: "g" },
      { key: "garlic", qty: 4, unit: "g" },
      { key: "salt", qty: 1, unit: "g" }
    ]
  },
  {
    match: /\b(chike?n\s+fry|chicken\s+fry|fried\s+chicken)\b/i,
    label: "Chicken Fry (generic spiced starter)",
    servingGrams: 200,
    ingredients: [
      { key: "chicken thigh", qty: 135, unit: "g" },
      { key: "oil", qty: 20, unit: "ml" },
      { key: "onion", qty: 18, unit: "g" },
      { key: "ginger", qty: 6, unit: "g" },
      { key: "garlic", qty: 6, unit: "g" },
      { key: "cornflour", qty: 8, unit: "g" },
      { key: "spices", qty: 5.5, unit: "g" },
      { key: "salt", qty: 1.5, unit: "g" }
    ]
  },
  {
    match: /\b(gajar\s+ka\s+halwa|carrot\s+halwa|halwa)\b/i,
    label: "Gajar Ka Halwa (generic Indian dessert)",
    servingGrams: 130,
    ingredients: [
      { key: "carrot", qty: 60, unit: "g" },
      { key: "milk", qty: 35, unit: "ml" },
      { key: "sugar", qty: 20, unit: "g" },
      { key: "ghee", qty: 10, unit: "g" },
      { key: "cashew", qty: 4, unit: "g" },
      { key: "cardamom", qty: 1, unit: "g" }
    ]
  },
  {
    match: /\b(tiramisu)\b/i,
    label: "Classic Tiramisu (generic dessert slice)",
    servingGrams: 120,
    ingredients: [
      { key: "cream", qty: 42, unit: "g" },
      { key: "cheese", qty: 28, unit: "g" },
      { key: "bread", qty: 22, unit: "g" },
      { key: "sugar", qty: 16, unit: "g" },
      { key: "coffee", qty: 8, unit: "g" },
      { key: "cocoa", qty: 4, unit: "g" }
    ]
  },
  {
    match: /\b(dal\s+rice|dal\s+chawal|khichdi)\b/i,
    label: "Dal Rice (generic comfort bowl)",
    servingGrams: 300,
    ingredients: [
      { key: "rice", qty: 155, unit: "g" },
      { key: "lentils", qty: 115, unit: "g" },
      { key: "tomato", qty: 12, unit: "g" },
      { key: "onion", qty: 8, unit: "g" },
      { key: "ghee", qty: 6, unit: "g" },
      { key: "spices", qty: 2.5, unit: "g" },
      { key: "salt", qty: 1.5, unit: "g" }
    ]
  },
  {
    match: /\b(egg\s+biryani)\b/i,
    label: "Egg Biryani (generic restaurant serving)",
    servingGrams: 330,
    ingredients: [
      { key: "basmati rice", qty: 185, unit: "g" },
      { key: "egg", qty: 80, unit: "g" },
      { key: "onion", qty: 28, unit: "g" },
      { key: "yogurt", qty: 16, unit: "g" },
      { key: "oil", qty: 10, unit: "ml" },
      { key: "ghee", qty: 5, unit: "g" },
      { key: "spices", qty: 4.5, unit: "g" },
      { key: "salt", qty: 1.5, unit: "g" }
    ]
  },
  {
    match: /\b(vanilla\s+ice\s*cream|ice\s*cream|gelato)\b/i,
    label: "Vanilla Ice Cream (generic dairy recipe)",
    servingGrams: 100,
    ingredients: [
      { key: "milk", qty: 50, unit: "ml" },
      { key: "cream", qty: 25, unit: "g" },
      { key: "sugar", qty: 19, unit: "g" },
      { key: "milk powder", qty: 5, unit: "g" },
      { key: "vanilla", qty: 1, unit: "g" }
    ]
  },
  {
    match: /\b(chocolate\s+brownie|brownie|fudge\s+cake)\b/i,
    label: "Chocolate Brownie (generic bakery recipe)",
    servingGrams: 95,
    ingredients: [
      { key: "chocolate", qty: 24, unit: "g" },
      { key: "butter", qty: 18, unit: "g" },
      { key: "sugar", qty: 24, unit: "g" },
      { key: "maida", qty: 16, unit: "g" },
      { key: "egg", qty: 10, unit: "g" },
      { key: "cocoa", qty: 3, unit: "g" }
    ]
  },
  {
    match: /\b(gulab\s+jamun)\b/i,
    label: "Gulab Jamun (2 pieces in syrup)",
    servingGrams: 110,
    ingredients: [
      { key: "khoya", qty: 32, unit: "g" },
      { key: "maida", qty: 10, unit: "g" },
      { key: "milk powder", qty: 8, unit: "g" },
      { key: "sugar", qty: 36, unit: "g" },
      { key: "ghee", qty: 10, unit: "g" },
      { key: "water", qty: 14, unit: "ml" }
    ]
  },
  {
    match: /\b(rasmalai|rasgulla)\b/i,
    label: "Milk Sweet (generic Indian dessert)",
    servingGrams: 120,
    ingredients: [
      { key: "milk", qty: 65, unit: "ml" },
      { key: "paneer", qty: 25, unit: "g" },
      { key: "sugar", qty: 24, unit: "g" },
      { key: "pistachio", qty: 4, unit: "g" },
      { key: "cardamom", qty: 2, unit: "g" }
    ]
  },
  {
    match: /\b(kulfi)\b/i,
    label: "Kulfi (generic frozen milk dessert)",
    servingGrams: 90,
    ingredients: [
      { key: "milk", qty: 50, unit: "ml" },
      { key: "khoya", qty: 18, unit: "g" },
      { key: "sugar", qty: 16, unit: "g" },
      { key: "pistachio", qty: 4, unit: "g" },
      { key: "cardamom", qty: 2, unit: "g" }
    ]
  },
  {
    match: /\b(mutton\s+(dum\s+|hyderabadi\s+)?biryani|lamb\s+biryani)\b/i,
    label: "Mutton Biryani (generic restaurant serving)",
    servingGrams: 360,
    ingredients: [
      { key: "basmati rice", qty: 180, unit: "g" },
      { key: "mutton", qty: 95, unit: "g" },
      { key: "onion", qty: 32, unit: "g" },
      { key: "yogurt", qty: 24, unit: "g" },
      { key: "oil", qty: 14, unit: "ml" },
      { key: "ghee", qty: 8, unit: "g" },
      { key: "spices", qty: 5.5, unit: "g" },
      { key: "salt", qty: 1.5, unit: "g" }
    ]
  },
  {
    match: /\b(veg\s+(dum\s+|hyderabadi\s+)?biryani|paneer\s+(dum\s+|hyderabadi\s+)?biryani)\b/i,
    label: "Veg/Paneer Biryani (generic serving)",
    servingGrams: 320,
    ingredients: [
      { key: "basmati rice", qty: 185, unit: "g" },
      { key: "paneer", qty: 38, unit: "g" },
      { key: "potato", qty: 30, unit: "g" },
      { key: "carrot", qty: 20, unit: "g" },
      { key: "green peas", qty: 15, unit: "g" },
      { key: "onion", qty: 15, unit: "g" },
      { key: "ghee", qty: 10, unit: "g" },
      { key: "spices", qty: 5.5, unit: "g" },
      { key: "salt", qty: 1.5, unit: "g" }
    ]
  },
  {
    match: /\b(chicken\s+(dum\s+|hyderabadi\s+)?biryani|hyderabadi\s+biryani|dum\s+biryani)\b/i,
    label: "Chicken Biryani (generic restaurant serving)",
    servingGrams: 350,
    ingredients: [
      { key: "basmati rice", qty: 180, unit: "g" },
      { key: "chicken thigh", qty: 95, unit: "g" },
      { key: "onion", qty: 30, unit: "g" },
      { key: "yogurt", qty: 22, unit: "g" },
      { key: "oil", qty: 11, unit: "ml" },
      { key: "ghee", qty: 6, unit: "g" },
      { key: "spices", qty: 5, unit: "g" },
      { key: "salt", qty: 1.5, unit: "g" }
    ]
  },
  {
    match: /\b(biryani)\b/i,
    label: "Veg/Paneer Biryani (generic serving)",
    servingGrams: 320,
    ingredients: [
      { key: "basmati rice", qty: 185, unit: "g" },
      { key: "paneer", qty: 38, unit: "g" },
      { key: "potato", qty: 30, unit: "g" },
      { key: "carrot", qty: 20, unit: "g" },
      { key: "green peas", qty: 15, unit: "g" },
      { key: "onion", qty: 15, unit: "g" },
      { key: "ghee", qty: 10, unit: "g" },
      { key: "spices", qty: 5.5, unit: "g" },
      { key: "salt", qty: 1.5, unit: "g" }
    ]
  },
  {
    match: /\b(butter\s+chicken|murgh\s+makhani|chicken\s+tikka\s+masala)\b/i,
    label: "Butter Chicken (generic restaurant curry)",
    servingGrams: 280,
    ingredients: [
      { key: "chicken", qty: 110, unit: "g" },
      { key: "tomato", qty: 85, unit: "g" },
      { key: "cream", qty: 28, unit: "g" },
      { key: "butter", qty: 20, unit: "g" },
      { key: "onion", qty: 18, unit: "g" },
      { key: "cashew", qty: 8, unit: "g" },
      { key: "sugar", qty: 4, unit: "g" },
      { key: "spices", qty: 5.5, unit: "g" },
      { key: "salt", qty: 1.5, unit: "g" }
    ]
  },
  {
    match: /\b(paneer\s+butter\s+masala|kadai\s+paneer|shahi\s+paneer|paneer\s+tikka\s+masala)\b/i,
    label: "Paneer Curry (generic restaurant serving)",
    servingGrams: 270,
    ingredients: [
      { key: "paneer", qty: 100, unit: "g" },
      { key: "tomato", qty: 82, unit: "g" },
      { key: "cream", qty: 26, unit: "g" },
      { key: "butter", qty: 16, unit: "g" },
      { key: "onion", qty: 25, unit: "g" },
      { key: "cashew", qty: 10, unit: "g" },
      { key: "sugar", qty: 4, unit: "g" },
      { key: "spices", qty: 5.5, unit: "g" },
      { key: "salt", qty: 1.5, unit: "g" }
    ]
  },
  {
    match: /\b(palak\s+paneer|saag\s+paneer)\b/i,
    label: "Palak Paneer (generic serving)",
    servingGrams: 260,
    ingredients: [
      { key: "spinach", qty: 110, unit: "g" },
      { key: "paneer", qty: 85, unit: "g" },
      { key: "onion", qty: 28, unit: "g" },
      { key: "tomato", qty: 18, unit: "g" },
      { key: "cream", qty: 10, unit: "g" },
      { key: "ghee", qty: 8, unit: "g" },
      { key: "spices", qty: 4, unit: "g" },
      { key: "salt", qty: 1.2, unit: "g" }
    ]
  },
  {
    match: /\b(dal\s+makhani|dal\s+bukhara)\b/i,
    label: "Dal Makhani (generic restaurant serving)",
    servingGrams: 260,
    ingredients: [
      { key: "black lentils", qty: 65, unit: "g" },
      { key: "water", qty: 100, unit: "ml" },
      { key: "tomato", qty: 42, unit: "g" },
      { key: "cream", qty: 25, unit: "g" },
      { key: "butter", qty: 18, unit: "g" },
      { key: "kidney beans", qty: 6, unit: "g" },
      { key: "spices", qty: 3, unit: "g" },
      { key: "salt", qty: 1.2, unit: "g" }
    ]
  },
  {
    match: /\b(dal\s+tadka|dal\s+fry|sambar|yellow\s+dal)\b/i,
    label: "Dal Tadka / Sambar (generic serving)",
    servingGrams: 240,
    ingredients: [
      { key: "lentils", qty: 145, unit: "g" },
      { key: "water", qty: 50, unit: "ml" },
      { key: "tomato", qty: 20, unit: "g" },
      { key: "onion", qty: 14, unit: "g" },
      { key: "ghee", qty: 7, unit: "g" },
      { key: "spices", qty: 3, unit: "g" },
      { key: "salt", qty: 1.2, unit: "g" }
    ]
  },
  {
    match: /\b(chicken\s+tikka|tandoori\s+chicken|chicken\s+kebab)\b/i,
    label: "Grilled Chicken Tikka / Tandoori (generic serving)",
    servingGrams: 220,
    ingredients: [
      { key: "chicken", qty: 165, unit: "g" },
      { key: "yogurt", qty: 30, unit: "g" },
      { key: "oil", qty: 10, unit: "ml" },
      { key: "ginger", qty: 5, unit: "g" },
      { key: "garlic", qty: 4, unit: "g" },
      { key: "lemon", qty: 3, unit: "ml" },
      { key: "spices", qty: 2, unit: "g" },
      { key: "salt", qty: 1.2, unit: "g" }
    ]
  },
  {
    match: /\b(chicken\s+65|chilli\s+chicken|pepper\s+chicken)\b/i,
    label: "Chicken 65 / Chilli Chicken (generic starter)",
    servingGrams: 200,
    ingredients: [
      { key: "chicken", qty: 120, unit: "g" },
      { key: "cornflour", qty: 20, unit: "g" },
      { key: "oil", qty: 18, unit: "ml" },
      { key: "yogurt", qty: 15, unit: "g" },
      { key: "onion", qty: 12, unit: "g" },
      { key: "chili sauce", qty: 8, unit: "g" },
      { key: "soy sauce", qty: 4, unit: "ml" },
      { key: "spices", qty: 2.2, unit: "g" },
      { key: "salt", qty: 0.8, unit: "g" }
    ]
  },
  {
    match: /\b(paneer\s+tikka)\b/i,
    label: "Paneer Tikka (generic grilled starter)",
    servingGrams: 210,
    ingredients: [
      { key: "paneer", qty: 125, unit: "g" },
      { key: "yogurt", qty: 30, unit: "g" },
      { key: "capsicum", qty: 22, unit: "g" },
      { key: "onion", qty: 20, unit: "g" },
      { key: "oil", qty: 8, unit: "ml" },
      { key: "spices", qty: 4, unit: "g" },
      { key: "salt", qty: 1.0, unit: "g" }
    ]
  },
  {
    match: /\b(garlic\s+pepper\s+prawns?|prawns?\s+fry|chilli\s+prawns?|shrimp)\b/i,
    label: "Garlic Pepper Prawns (generic starter)",
    servingGrams: 190,
    ingredients: [
      { key: "prawns", qty: 125, unit: "g" },
      { key: "butter", qty: 15, unit: "g" },
      { key: "garlic", qty: 10, unit: "g" },
      { key: "capsicum", qty: 20, unit: "g" },
      { key: "oil", qty: 8, unit: "ml" },
      { key: "soy sauce", qty: 5, unit: "ml" },
      { key: "black pepper", qty: 4, unit: "g" },
      { key: "coriander", qty: 2.2, unit: "g" },
      { key: "salt", qty: 0.8, unit: "g" }
    ]
  },
  {
    match: /\b(hara\s+bhara\s+kabab|veg\s+kabab|veg\s+kebab)\b/i,
    label: "Hara Bhara Kabab (generic starter)",
    servingGrams: 180,
    ingredients: [
      { key: "spinach", qty: 55, unit: "g" },
      { key: "potato", qty: 55, unit: "g" },
      { key: "green peas", qty: 30, unit: "g" },
      { key: "besan", qty: 15, unit: "g" },
      { key: "breadcrumbs", qty: 10, unit: "g" },
      { key: "oil", qty: 11, unit: "ml" },
      { key: "spices", qty: 3, unit: "g" },
      { key: "salt", qty: 1.0, unit: "g" }
    ]
  },
  {
    match: /\b(crispy\s+corn)\b/i,
    label: "Crispy Corn (generic starter)",
    servingGrams: 170,
    ingredients: [
      { key: "corn", qty: 105, unit: "g" },
      { key: "cornflour", qty: 24, unit: "g" },
      { key: "oil", qty: 18, unit: "ml" },
      { key: "onion", qty: 12, unit: "g" },
      { key: "capsicum", qty: 7, unit: "g" },
      { key: "spices", qty: 3, unit: "g" },
      { key: "salt", qty: 1.0, unit: "g" }
    ]
  },
  {
    match: /\b(veg\s+fried\s+rice|fried\s+rice)\b/i,
    label: "Veg Fried Rice (generic serving)",
    servingGrams: 280,
    ingredients: [
      { key: "rice", qty: 185, unit: "g" },
      { key: "carrot", qty: 22, unit: "g" },
      { key: "cabbage", qty: 22, unit: "g" },
      { key: "capsicum", qty: 18, unit: "g" },
      { key: "beans", qty: 12, unit: "g" },
      { key: "oil", qty: 11, unit: "ml" },
      { key: "soy sauce", qty: 7, unit: "ml" },
      { key: "garlic", qty: 2, unit: "g" },
      { key: "salt", qty: 1.0, unit: "g" }
    ]
  },
  {
    match: /\b(masala\s+dosa|dosa)\b/i,
    label: "Masala Dosa (generic serving)",
    servingGrams: 220,
    ingredients: [
      { key: "rice flour", qty: 115, unit: "g" },
      { key: "potato", qty: 70, unit: "g" },
      { key: "onion", qty: 18, unit: "g" },
      { key: "oil", qty: 12, unit: "ml" },
      { key: "spices", qty: 4, unit: "g" },
      { key: "salt", qty: 1.0, unit: "g" }
    ]
  },
  {
    match: /\b(idli)\b/i,
    label: "Steamed Idli (3 pieces)",
    servingGrams: 150,
    ingredients: [
      { key: "rice flour", qty: 135, unit: "g" },
      { key: "water", qty: 14, unit: "ml" },
      { key: "salt", qty: 1.0, unit: "g" }
    ]
  },
  {
    match: /\b(butter\s+naan|garlic\s+naan|naan|roti|paratha|kulcha)\b/i,
    label: "Indian Bread (generic Naan/Paratha)",
    servingGrams: 100,
    ingredients: [
      { key: "maida", qty: 62, unit: "g" },
      { key: "water", qty: 22, unit: "ml" },
      { key: "yogurt", qty: 8, unit: "g" },
      { key: "butter", qty: 7, unit: "g" },
      { key: "salt", qty: 1.0, unit: "g" }
    ]
  },
  {
    match: /\b(fresh\s+juice|orange\s+juice|juice)\b/i,
    label: "Fresh Fruit Juice (generic glass)",
    servingGrams: 250,
    ingredients: [
      { key: "orange juice", qty: 225, unit: "ml" },
      { key: "sugar", qty: 12, unit: "g" },
      { key: "lemon", qty: 5, unit: "ml" },
      { key: "water", qty: 8, unit: "ml" }
    ]
  },
  {
    match: /\b(mango\s+lassi|lassi)\b/i,
    label: "Lassi (generic yogurt drink)",
    servingGrams: 250,
    ingredients: [
      { key: "yogurt", qty: 140, unit: "g" },
      { key: "mango", qty: 55, unit: "g" },
      { key: "milk", qty: 30, unit: "ml" },
      { key: "sugar", qty: 24, unit: "g" },
      { key: "cardamom", qty: 1, unit: "g" }
    ]
  },
  {
    match: /\b(milkshake|shake)\b/i,
    label: "Milkshake (generic glass)",
    servingGrams: 300,
    ingredients: [
      { key: "milk", qty: 185, unit: "ml" },
      { key: "ice cream", qty: 75, unit: "g" },
      { key: "sugar", qty: 22, unit: "g" },
      { key: "chocolate", qty: 18, unit: "g" }
    ]
  },
  {
    match: /\b(chai|masala\s+tea|tea)\b/i,
    label: "Masala Chai (generic cup)",
    servingGrams: 150,
    ingredients: [
      { key: "milk", qty: 75, unit: "ml" },
      { key: "water", qty: 60, unit: "ml" },
      { key: "sugar", qty: 11, unit: "g" },
      { key: "tea leaves", qty: 3, unit: "g" },
      { key: "ginger", qty: 1, unit: "g" }
    ]
  },
  {
    match: /\b(cold\s+coffee|cappuccino|latte|coffee)\b/i,
    label: "Coffee (generic milk-based cup)",
    servingGrams: 200,
    ingredients: [
      { key: "milk", qty: 140, unit: "ml" },
      { key: "water", qty: 40, unit: "ml" },
      { key: "sugar", qty: 14, unit: "g" },
      { key: "coffee", qty: 6, unit: "g" }
    ]
  },
  {
    match: /\b(mojito|lime\s+soda|lemonade|mocktail|cooler)\b/i,
    label: "Lime Cooler / Mocktail (generic glass)",
    servingGrams: 250,
    ingredients: [
      { key: "water", qty: 200, unit: "ml" },
      { key: "sugar", qty: 24, unit: "g" },
      { key: "lemon", qty: 20, unit: "ml" },
      { key: "mint", qty: 5, unit: "g" },
      { key: "salt", qty: 1, unit: "g" }
    ]
  },
  {
    match: /\b(noodles|chowmein|hakka)\b/i,
    label: "Stir-Fried Noodles (generic serving)",
    servingGrams: 260,
    ingredients: [
      { key: "noodles", qty: 165, unit: "g" },
      { key: "cabbage", qty: 25, unit: "g" },
      { key: "carrot", qty: 20, unit: "g" },
      { key: "capsicum", qty: 20, unit: "g" },
      { key: "oil", qty: 15, unit: "ml" },
      { key: "soy sauce", qty: 10, unit: "ml" },
      { key: "chili sauce", qty: 4, unit: "g" },
      { key: "salt", qty: 1, unit: "g" }
    ]
  },
  {
    match: /\b(pizza)\b/i,
    label: "Pizza (generic 2 slices)",
    servingGrams: 220,
    ingredients: [
      { key: "maida", qty: 90, unit: "g" },
      { key: "mozzarella", qty: 55, unit: "g" },
      { key: "tomato", qty: 40, unit: "g" },
      { key: "water", qty: 20, unit: "ml" },
      { key: "oil", qty: 8, unit: "ml" },
      { key: "capsicum", qty: 5, unit: "g" },
      { key: "salt", qty: 2, unit: "g" }
    ]
  },
  {
    match: /\b(burger)\b/i,
    label: "Burger (generic serving)",
    servingGrams: 210,
    ingredients: [
      { key: "bread", qty: 68, unit: "g" },
      { key: "potato", qty: 65, unit: "g" },
      { key: "cheese", qty: 20, unit: "g" },
      { key: "mayonnaise", qty: 15, unit: "g" },
      { key: "lettuce", qty: 15, unit: "g" },
      { key: "tomato", qty: 15, unit: "g" },
      { key: "oil", qty: 10, unit: "ml" },
      { key: "salt", qty: 2, unit: "g" }
    ]
  },
  {
    match: /\b(pasta|alfredo|arrabbiata)\b/i,
    label: "Pasta (generic serving)",
    servingGrams: 260,
    ingredients: [
      { key: "pasta", qty: 145, unit: "g" },
      { key: "cream", qty: 35, unit: "g" },
      { key: "cheese", qty: 22, unit: "g" },
      { key: "tomato", qty: 35, unit: "g" },
      { key: "butter", qty: 10, unit: "g" },
      { key: "garlic", qty: 5, unit: "g" },
      { key: "spices", qty: 6.5, unit: "g" },
      { key: "salt", qty: 1.5, unit: "g" }
    ]
  },
  {
    match: /\b(soup)\b/i,
    label: "Soup (generic bowl)",
    servingGrams: 240,
    ingredients: [
      { key: "water", qty: 165, unit: "ml" },
      { key: "tomato", qty: 30, unit: "g" },
      { key: "carrot", qty: 18, unit: "g" },
      { key: "cornflour", qty: 10, unit: "g" },
      { key: "butter", qty: 6, unit: "g" },
      { key: "soy sauce", qty: 5, unit: "ml" },
      { key: "spices", qty: 4.5, unit: "g" },
      { key: "salt", qty: 1.5, unit: "g" }
    ]
  },
  {
    match: /\b(salad)\b/i,
    label: "Fresh Salad (generic bowl)",
    servingGrams: 200,
    ingredients: [
      { key: "lettuce", qty: 60, unit: "g" },
      { key: "cucumber", qty: 55, unit: "g" },
      { key: "tomato", qty: 45, unit: "g" },
      { key: "carrot", qty: 20, unit: "g" },
      { key: "lemon", qty: 10, unit: "ml" },
      { key: "oil", qty: 8, unit: "ml" },
      { key: "salt", qty: 1.0, unit: "g" },
      { key: "black pepper", qty: 1.0, unit: "g" }
    ]
  }
];

function round1(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 10) / 10;
}

function round0(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n);
}

function findDbKey(rawName) {
  const s = String(rawName || "").trim().toLowerCase();
  if (!s) return null;
  if (INGREDIENTS_DB[s]) return s;
  for (const [regex, key] of INGREDIENT_ALIASES) {
    if (regex.test(s) && INGREDIENTS_DB[key]) return key;
  }
  return null;
}

function normalizeUnit(unit) {
  const u = String(unit || "g").trim().toLowerCase();
  if (["ml", "l", "g", "kg", "tbsp", "tsp", "cup", "oz", "pcs"].includes(u)) return u;
  return "g";
}

function toGramsEquivalent(qty, unit) {
  const q = Math.max(0, Math.min(10000, Number(qty) || 0));
  switch (unit) {
    case "kg":
    case "l":
      return q * 1000;
    case "tbsp":
      return q * 15;
    case "tsp":
      return q * 5;
    case "cup":
      return q * 240;
    case "oz":
      return q * 28.35;
    case "pcs":
      return q * 50;
    case "ml":
    case "g":
    default:
      return q;
  }
}

function computeTotalsFromIngredients(resolvedList, servingSizeGramsOverride) {
  let totalGrams = 0;
  let cal = 0, sugar = 0, protein = 0, fat = 0, satFat = 0, carbs = 0, fiber = 0, sodium = 0;
  const allergenSet = new Set();
  let matchedCount = 0;
  let unknownCount = 0;

  const cleanIngredients = resolvedList.slice(0, 10).map(item => {
    const qty = Math.max(0, Math.min(5000, Number(item.quantity) || 0));
    const unit = normalizeUnit(item.unit);
    const grams = toGramsEquivalent(qty, unit);
    totalGrams += grams;
    const dbKey = item.dbKey || findDbKey(item.name);
    const ref = dbKey ? INGREDIENTS_DB[dbKey] : null;
    if (ref && grams > 0) {
      const f = grams / 100;
      cal += ref.cal * f;
      sugar += ref.sugar * f;
      protein += ref.protein * f;
      fat += ref.fat * f;
      satFat += ref.satFat * f;
      carbs += ref.carbs * f;
      fiber += ref.fiber * f;
      sodium += ref.sodium * f;
      (ref.allergens || []).forEach(a => allergenSet.add(a));
      matchedCount += 1;
    } else if (item.usdaNutrients && grams > 0) {
      const u = item.usdaNutrients;
      const f = grams / 100;
      cal += (Number(u.calories) || 0) * f;
      sugar += (Number(u.sugar) || 0) * f;
      protein += (Number(u.protein) || 0) * f;
      fat += (Number(u.fat) || 0) * f;
      satFat += (Number(u.saturatedFat) || 0) * f;
      carbs += (Number(u.carbs) || 0) * f;
      fiber += (Number(u.fiber) || 0) * f;
      sodium += (Number(u.sodium) || 0) * f;
      matchedCount += 1;
    } else if (grams > 0) {
      unknownCount += 1;
    }
    return {
      name: String(item.name || (ref ? ref.name : "Ingredient")).trim().slice(0, 60),
      quantity: round1(qty),
      unit
    };
  });

  const servingGrams = Math.max(
    10,
    Math.min(5000, Number(servingSizeGramsOverride) || totalGrams || 100)
  );
  const per100Factor = servingGrams > 0 ? 100 / servingGrams : 1;

  const perServing = {
    calories: round0(cal),
    sugar: round1(sugar),
    protein: round1(protein),
    fat: round1(fat),
    saturatedFat: round1(satFat),
    carbs: round1(carbs),
    fiber: round1(fiber),
    sodium: round0(sodium)
  };

  const per100g = {
    calories: round0(cal * per100Factor),
    sugar: round1(sugar * per100Factor),
    protein: round1(protein * per100Factor),
    fat: round1(fat * per100Factor),
    saturatedFat: round1(satFat * per100Factor),
    carbs: round1(carbs * per100Factor),
    fiber: round1(fiber * per100Factor),
    sodium: round0(sodium * per100Factor)
  };

  // Evidence-based conservative warnings (UK FSA / WHO reference thresholds)
  const warnings = [];
  if (per100g.sugar >= 15 || perServing.sugar >= 22.5) {
    warnings.push("high-sugar");
  }
  if (per100g.sodium >= 400 || perServing.sodium >= 600) {
    warnings.push("high-sodium");
  }
  if (per100g.saturatedFat >= 5 || perServing.saturatedFat >= 6) {
    warnings.push("high-saturated-fat");
  }

  return {
    ingredients: cleanIngredients,
    servingSizeGrams: round0(servingGrams),
    perServing,
    per100g,
    allergens: Array.from(allergenSet).filter(a => ALLERGEN_LIST.includes(a)),
    warnings,
    matchedCount,
    unknownCount
  };
}

function buildCategoryFallback({ name, description, category, diet }) {
  const text = `${name || ""} ${description || ""}`;
  const isNonVeg = diet === "non-veg" || /\b(chicken|mutton|lamb|fish|prawn|shrimp|egg|meat|beef|pork)\b/i.test(text);
  const detectedKey = (() => {
    const words = text.split(/[,;/|()+&-]+|\s+/);
    for (const w of words) {
      const k = findDbKey(w);
      if (k && !["water", "salt", "oil", "spices"].includes(k)) return k;
    }
    return null;
  })();

  if (category === "Drinks") {
    const baseKey = detectedKey || (/\b(juice|fruit|mango|orange|berry|melon)\b/i.test(text) ? "orange juice" : "milk");
    return {
      label: `Generic Drink estimate (${INGREDIENTS_DB[baseKey].name} base)`,
      servingGrams: 220,
      ingredients: [
        { key: baseKey, qty: 170, unit: "ml" },
        { key: "water", qty: 32, unit: "ml" },
        { key: "sugar", qty: 18, unit: "g" }
      ]
    };
  }
  if (category === "Desserts") {
    const baseKey = detectedKey || "milk";
    return {
      label: `Generic Dessert estimate (${INGREDIENTS_DB[baseKey].name} base)`,
      servingGrams: 110,
      ingredients: [
        { key: baseKey, qty: 48, unit: "g" },
        { key: "sugar", qty: 26, unit: "g" },
        { key: "cream", qty: 18, unit: "g" },
        { key: "maida", qty: 16, unit: "g" },
        { key: "vanilla", qty: 2, unit: "g" }
      ]
    };
  }
  if (category === "Starters") {
    const baseKey = detectedKey || (isNonVeg ? "chicken" : "paneer");
    return {
      label: `Generic Starter estimate (${INGREDIENTS_DB[baseKey].name} base)`,
      servingGrams: 190,
      ingredients: [
        { key: baseKey, qty: 105, unit: "g" },
        { key: "onion", qty: 25, unit: "g" },
        { key: "capsicum", qty: 18, unit: "g" },
        { key: "cornflour", qty: 14, unit: "g" },
        { key: "oil", qty: 16, unit: "ml" },
        { key: "spices", qty: 10, unit: "g" },
        { key: "salt", qty: 2, unit: "g" }
      ]
    };
  }
  if (category === "Biryani") {
    const baseKey = detectedKey || (isNonVeg ? "chicken" : "paneer");
    return {
      label: `Generic Biryani estimate (${INGREDIENTS_DB[baseKey].name} base)`,
      servingGrams: 330,
      ingredients: [
        { key: "basmati rice", qty: 180, unit: "g" },
        { key: baseKey, qty: 80, unit: "g" },
        { key: "onion", qty: 30, unit: "g" },
        { key: "yogurt", qty: 18, unit: "g" },
        { key: "oil", qty: 12, unit: "ml" },
        { key: "ghee", qty: 5, unit: "g" },
        { key: "spices", qty: 3.5, unit: "g" },
        { key: "salt", qty: 1.5, unit: "g" }
      ]
    };
  }
  // Main Course / fallback
  const mainKey = detectedKey || (isNonVeg ? "chicken" : "paneer");
  return {
    label: `Generic Main Course estimate (${INGREDIENTS_DB[mainKey].name} base)`,
    servingGrams: 260,
    ingredients: [
      { key: mainKey, qty: 105, unit: "g" },
      { key: "tomato", qty: 65, unit: "g" },
      { key: "onion", qty: 40, unit: "g" },
      { key: "water", qty: 22, unit: "ml" },
      { key: "oil", qty: 16, unit: "ml" },
      { key: "cream", qty: 6, unit: "g" },
      { key: "spices", qty: 4.5, unit: "g" },
      { key: "salt", qty: 1.5, unit: "g" }
    ]
  };
}

function matchDishTemplate({ name, description, category, diet }) {
  const dishName = String(name || "");
  for (const tpl of RECIPE_TEMPLATES) {
    if (tpl.match.test(dishName)) {
      return tpl;
    }
  }
  const hay = `${dishName} ${description || ""}`;
  for (const tpl of RECIPE_TEMPLATES) {
    if (tpl.match.test(hay)) {
      return tpl;
    }
  }
  return buildCategoryFallback({ name, description, category, diet });
}

function detectExtraAllergens(text) {
  const found = new Set();
  const s = String(text || "");
  if (/\b(milk|cream|butter|ghee|paneer|cheese|yogurt|curd|khoya|mawa|whey|dairy|lassi|ice\s*cream)\b/i.test(s)) found.add("Milk");
  if (/\b(egg|eggs|mayo|mayonnaise|custard|cake|brownie)\b/i.test(s)) found.add("Eggs");
  if (/\b(peanut|peanuts|groundnut|moongphali)\b/i.test(s)) found.add("Peanuts");
  if (/\b(cashew|kaju|almond|badam|pistachio|pista|walnut|nut|nuts|coconut)\b/i.test(s)) found.add("Tree Nuts");
  if (/\b(soy|soya|tofu|soy\s+sauce|edamame)\b/i.test(s)) found.add("Soy");
  if (/\b(wheat|maida|atta|flour|bread|bun|naan|roti|paratha|pasta|noodle|pizza|gluten|semolina|rava)\b/i.test(s)) found.add("Gluten");
  if (/\b(fish|salmon|tuna|rohu|pomfret)\b/i.test(s)) found.add("Fish");
  if (/\b(prawn|prawns|shrimp|crab|lobster|shellfish)\b/i.test(s)) found.add("Shellfish");
  if (/\b(sesame|til|tahini)\b/i.test(s)) found.add("Sesame");
  return Array.from(found);
}

async function fetchUsdaIngredient(queryName, apiKey) {
  if (!apiKey || !queryName) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const url = new URL("https://api.nal.usda.gov/fdc/v1/foods/search");
    url.searchParams.set("api_key", apiKey);
    url.searchParams.set("query", queryName);
    url.searchParams.set("pageSize", "1");
    url.searchParams.set("dataType", "Foundation,SR Legacy");
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return null;
    const data = await resp.json().catch(() => null);
    const food = data?.foods?.[0];
    if (!food || !Array.isArray(food.foodNutrients)) return null;
    const mapNum = id => {
      const n = food.foodNutrients.find(fn => fn.nutrientId === id);
      return n && Number.isFinite(Number(n.value)) ? Number(n.value) : 0;
    };
    return {
      calories: mapNum(1008),
      protein: mapNum(1003),
      fat: mapNum(1004),
      carbs: mapNum(1005),
      fiber: mapNum(1079),
      sugar: mapNum(2000),
      sodium: mapNum(1093),
      saturatedFat: mapNum(1258)
    };
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function detectIngredientsWithGemini({ name, description, category, diet }) {
  const geminiKey = process.env.GEMINI_API_KEY || "";
  if (!geminiKey) return null;
  const model = /^[a-zA-Z0-9.-]{3,60}$/.test(process.env.GEMINI_MODEL || "") ? process.env.GEMINI_MODEL : "gemini-2.0-flash";
  const prompt = [
    "You are a culinary nutrition assistant. Estimate typical restaurant ingredients and realistic quantities (in grams or ml) for one standard serving of this dish.",
    `Dish: "${name}", Category: "${category}", Diet: "${diet}", Description: "${description || "none"}".`,
    "Return ONLY valid JSON with shape:",
    '{"servingSizeGrams":250,"label":"short recipe label","ingredients":[{"name":"Milk","quantity":50,"unit":"ml"}]}',
    "Use 3-10 core ingredients. Never claim exact restaurant values."
  ].join("\n");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const resp = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, responseMimeType: "application/json" }
      })
    });
    if (!resp.ok) return null;
    const data = await resp.json().catch(() => null);
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const parsed = JSON.parse(rawText);
    if (!parsed || !Array.isArray(parsed.ingredients) || !parsed.ingredients.length) return null;
    return {
      label: String(parsed.label || `${name} (AI-estimated ingredients)`).slice(0, 120),
      servingSizeGrams: Math.max(20, Math.min(2000, Number(parsed.servingSizeGrams) || 200)),
      ingredients: parsed.ingredients
        .slice(0, 10)
        .filter(it => it && it.name && Number(it.quantity) > 0)
        .map(it => ({
          name: String(it.name).trim().slice(0, 60),
          quantity: Math.max(0.5, Math.min(2000, Number(it.quantity) || 0)),
          unit: normalizeUnit(it.unit)
        }))
    };
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function getNutritionProviderStatus() {
  return {
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    usdaConfigured: Boolean(process.env.USDA_FDC_API_KEY),
    builtInDbIngredients: Object.keys(INGREDIENTS_DB).length,
    recipeTemplates: RECIPE_TEMPLATES.length
  };
}

/**
 * Main analyzer entrypoint.
 * Never fabricates exact restaurant lab data — always tags generic / AI estimates honestly.
 */
async function analyzeDishNutrition(input = {}) {
  const name = String(input.name || "").trim().slice(0, 80);
  if (!name) {
    throw Object.assign(new Error("Dish name is required for nutrition analysis."), { statusCode: 400 });
  }
  const description = String(input.description || "").trim().slice(0, 300);
  const category = ["Starters", "Biryani", "Main Course", "Desserts", "Drinks"].includes(input.category)
    ? input.category
    : "Main Course";
  const diet = input.diet === "non-veg" ? "non-veg" : "veg";
  const servingOverride = Number(input.servingSizeGrams) > 0 ? Number(input.servingSizeGrams) : 0;
  const usdaKey = process.env.USDA_FDC_API_KEY || "";

  let rawIngredients = [];
  let source = "reference-db";
  let sourceLabel = "";
  let recipeNote = "";

  // 1. Explicit owner-provided recipe takes top priority
  if (Array.isArray(input.ingredients) && input.ingredients.length > 0) {
    rawIngredients = input.ingredients
      .slice(0, 10)
      .filter(it => it && String(it.name || "").trim() && Number(it.quantity) > 0)
      .map(it => ({
        name: String(it.name).trim().slice(0, 60),
        quantity: Number(it.quantity),
        unit: normalizeUnit(it.unit)
      }));
    if (rawIngredients.length > 0) {
      source = "owner-recipe";
      sourceLabel = "Calculated from owner-entered ingredients";
    }
  }

  // 2. Optional Gemini AI ingredient detection (only when owner didn't provide explicit recipe)
  if (!rawIngredients.length && process.env.GEMINI_API_KEY) {
    const aiPlan = await detectIngredientsWithGemini({ name, description, category, diet });
    if (aiPlan && aiPlan.ingredients.length > 0) {
      rawIngredients = aiPlan.ingredients;
      source = "gemini+reference-db";
      sourceLabel = "AI-detected ingredients + reference composition DB";
      recipeNote = aiPlan.label;
      if (!servingOverride && aiPlan.servingSizeGrams) {
        input = { ...input, servingSizeGrams: aiPlan.servingSizeGrams };
      }
    }
  }

  // 3. Built-in generic Indian/global recipe reference template
  if (!rawIngredients.length) {
    const tpl = matchDishTemplate({ name, description, category, diet });
    rawIngredients = tpl.ingredients.map(it => ({
      dbKey: it.key,
      name: INGREDIENTS_DB[it.key]?.name || it.key,
      quantity: it.qty,
      unit: it.unit || INGREDIENTS_DB[it.key]?.unit || "g"
    }));
    source = "reference-db";
    sourceLabel = "Generic food composition reference (IFCT/USDA ranges)";
    recipeNote = tpl.label;
    if (!servingOverride && tpl.servingGrams) {
      input = { ...input, servingSizeGrams: tpl.servingGrams };
    }
  }

  // 4. Optional USDA FoodData Central enrichment for any ingredient not in built-in DB
  if (usdaKey) {
    let usedUsda = false;
    const enriched = [];
    for (const item of rawIngredients) {
      const dbKey = item.dbKey || findDbKey(item.name);
      if (!dbKey) {
        const u = await fetchUsdaIngredient(item.name, usdaKey);
        if (u) {
          usedUsda = true;
          enriched.push({ ...item, usdaNutrients: u });
          continue;
        }
      }
      enriched.push({ ...item, dbKey });
    }
    rawIngredients = enriched;
    if (usedUsda) {
      source = source === "owner-recipe" ? "owner-recipe+usda" : "usda+reference-db";
      sourceLabel = source === "owner-recipe+usda"
        ? "Owner recipe + USDA FoodData Central"
        : "USDA FoodData Central + reference DB";
    }
  }

  const calc = computeTotalsFromIngredients(rawIngredients, Number(input.servingSizeGrams) || 0);
  const textAllergens = detectExtraAllergens(`${name} ${description} ${calc.ingredients.map(i => i.name).join(" ")}`);
  const mergedAllergens = Array.from(new Set([...calc.allergens, ...textAllergens]))
    .filter(a => ALLERGEN_LIST.includes(a));

  const verificationStatus = source.startsWith("owner-recipe") ? "owner-edited" : "estimated";

  const disclaimer = verificationStatus === "estimated"
    ? "Approximate estimate based on generic recipe & food composition data. Actual values depend on this restaurant's exact recipe, oil/sugar used, and portion size."
    : "Calculated from the restaurant owner's entered ingredients using standard food composition references. Lab testing is required for certified nutrition labels.";

  return {
    name,
    category,
    diet,
    recipeLabel: recipeNote || `${name} (${sourceLabel})`,
    servingSizeGrams: calc.servingSizeGrams,
    ingredients: calc.ingredients,
    per100g: calc.per100g,
    perServing: calc.perServing,
    allergens: mergedAllergens,
    warnings: calc.warnings,
    source,
    sourceLabel,
    verificationStatus,
    disclaimer,
    unmatchedIngredients: calc.unknownCount,
    analyzedAt: Date.now()
  };
}

module.exports = {
  ALLERGEN_LIST,
  INGREDIENTS_DB,
  analyzeDishNutrition,
  computeTotalsFromIngredients,
  getNutritionProviderStatus
};
