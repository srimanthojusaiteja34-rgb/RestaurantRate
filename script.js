/* ================================================================
   DineFlow — Core Logic, Rating Engine & Owner Insights
   ================================================================ */

import {
  ADMIN_UID,
  isPrimaryAdminUser,
  signInWithGoogle,
  signOutUser,
  onAuthChange,
  getStandaloneUrl,
  upsertRestaurant,
  updateRestaurantLocationDetails,
  removeRestaurantMapPin,
  adminHideRestaurantFromPublic,
  publishStarterRestaurant,
  deleteRestaurantCascade,
  createDish,
  updateDish,
  updateDishStatus,
  deleteDishDoc,
  saveReview,
  deleteReviewDoc,
  createOrder,
  updateOrderStatus,
  markOrderPayment,
  getCurrentUserIdToken,
  isValidUtrFormat,
  claimOrderUpiPayment,
  rejectOrderUpiClaim,
  deleteOrderDoc,
  subscribeOwnerOrders,
  subscribeCustomerOrders,
  subscribeMyOwnerAccess,
  submitOwnerRequest,
  subscribeAdminOwnerRequests,
  subscribeAppPublicSettings,
  subscribeAdminSecurityControls,
  updateMaxApprovedOwners,
  setOwnerRequestsOpen,
  setApprovedOwnerStatus,
  approveOwnerRequest,
  rejectOwnerRequest,
  revokeApprovedOwner,
  subscribeRestaurants,
  subscribePublicMenu,
  subscribeRestaurantData,
  subscribePublicRestaurants,
  subscribeAllPublicDishes,
  subscribeMyReviews,
  subscribePublicGalleryReviews,
  replyToReview,
  toggleReviewHelpful,
  makeFavoriteId,
  subscribeUserFavorites,
  saveFavorite,
  removeFavorite,
  submitReviewReport,
  subscribeAdminReports,
  resolveReportDoc,
  adminDeleteReportedReview,
  subscribeRestaurantNutrition,
  getDishNutritionDoc,
  saveDishNutrition
} from "./firebase.js";

(() => {
  "use strict";

  const STORAGE_KEY = "restaurantRate_v3";
  const CATEGORIES = ["All", "Starters", "Biryani", "Main Course", "Desserts", "Drinks"];

  let currentUser = null;
  let cloudRestaurants = {};
  let unsubRestaurants = null;
  let unsubPublicMenu = null;
  let unsubNutrition = null;
  let restaurantNutrition = {};
  let nutritionInFlightIds = new Set();
  let nutritionFailedIds = new Map();
  let nutritionMigrationRunning = false;
  let activeNutritionDishId = null;
  let activeNutritionPortion = "100g";
  let nutEditDishId = null;
  let nutEditAllergens = new Set();
  let unsubActiveData = null;
  let unsubOwnerOrders = null;
  let unsubCustomerOrders = null;
  let unsubMyAccess = null;
  let unsubAdminApprovals = null;
  let unsubPublicSettings = null;
  let unsubAdminSecurity = null;
  let unsubPublicRests = null;
  let unsubAllPublicDishes = null;
  let unsubMyReviews = null;
  let unsubPublicGallery = null;
  let unsubUserFavorites = null;
  let unsubAdminReports = null;
  let myOwnerAccess = { isAdmin: false, isApproved: false, isSuspended: false, request: null, loaded: false };
  let hadActiveOwnerAccess = false;
  let initialOwnerForceLogoutAt = null;
  let appPublicSettings = { allowOwnerRequests: true };
  let adminSettings = { maxApprovedOwners: 25 };
  let adminSecurityLogs = [];
  let adminRequests = [];
  let adminApproved = [];
  let adminReports = [];
  let publicRestaurantsList = [];
  let allPublicDishesList = [];
  let mySubmittedReviews = [];
  let publicGalleryReviews = [];
  let userFavorites = [];
  let activeFavTab = "favorites";
  let activeRankTab = "top-rated";
  let activeAiMood = "comfort";
  let aiStatus = { aiConfigured: false, engine: "fallback" };
  let draftReviewPhotos = [];
  let editingExistingReviewId = null;
  let draftRestCoverImage = null; // null = unchanged, "" = cleared, string = new image
  let userLocation = null; // { lat, lng, label } — strictly in-memory, never stored publicly
  let mapViewMode = "map";
  let gmapInstance = null;
  let gmapMarkers = [];
  let gmapInfoWindow = null;
  let gmapLoaded = false;
  let gmapErrorMsg = "";
  let ownerMapSelectedRestId = "";
  let ownerMapPickMode = false;
  let draftPickedLocation = null; // { lat, lng }
  let ownerDraftMarker = null;
  const RECENT_SEARCHES_KEY = "dineflow_recentSearches_v1";
  const THEME_KEY = "dineflow_theme_v1";
  let ownerOrders = [];
  let customerOrders = [];
  let orderFilter = "active";
  let cart = new Map(); // dishId -> qty
  let qrTableParam = "";
  let billRateDishIds = new Set(); // dishIds encoded in Bill's Rate Our Food QR
  let billRateRef = "";
  let showFullMenuOverride = false;
  const BILL_RATE_ID_RE = /^[a-zA-Z0-9_-]{1,60}$/;
  const BILL_RATE_MAX_URL_LEN = 1000;
  let activeCloudSynced = false;
  let authFallbackNeeded = false;
  let notifications = [];
  let notifPrefs = { sound: true, vibrate: true };
  let reviewsNotifInitialized = false;
  let knownReviewIds = new Set();
  let adminReqNotifInitialized = false;
  let knownPendingReqKeys = new Set();
  let pendingNotifView = "";
  const NOTIF_MAX_ITEMS = 40;
  const NOTIF_PREFS_KEY = "foodRate_notifPrefs_v1";

  const ASPECTS = [
    { key: "taste", label: "Taste & Flavor", advice: "Taste-test seasoning consistency before plating and refresh core spice blends." },
    { key: "temperature", label: "Serving Temp", advice: "Warm plates and tighten handoff time between kitchen pass and table." },
    { key: "portion", label: "Portion Size", advice: "Standardize ladle/portion weights or review value against price." },
    { key: "value", label: "Value for Money", advice: "Balance pricing with portion size, garnishes, or side accompaniments." },
    { key: "presentation", label: "Presentation", advice: "Use consistent plating guides, clean rims, and fresh finishing garnishes." }
  ];

  const ISSUE_TAGS = [
    "Too salty",
    "Too spicy",
    "Bland / underseasoned",
    "Too oily",
    "Served cold",
    "Small portion",
    "Overcooked",
    "Undercooked",
    "Slow serving",
    "Overpriced",
    "Not fresh",
    "Texture off"
  ];

  const PRAISE_TAGS = [
    "Great flavor",
    "Perfect spice",
    "Served hot",
    "Generous portion",
    "Fresh ingredients",
    "Great value",
    "Nice plating"
  ];

  const STAR_LABELS = {
    1: "Needs serious improvement",
    2: "Below expectations — tell us why",
    3: "Decent, with clear room to improve",
    4: "Really good dish",
    5: "Outstanding — keep it on the menu!"
  };

  const TAG_ADVICE = {
    "Too salty": "Audit salt measurements in marinades and finishing sauces.",
    "Too spicy": "Dial back default heat and offer spice level choice at order.",
    "Bland / underseasoned": "Boost marinade rest time, aromatics, and finishing seasoning.",
    "Too oily": "Check frying oil temperature and drain thoroughly before serving.",
    "Served cold": "Shorten pass wait times and pre-warm serving bowls/plates.",
    "Small portion": "Calibrate portion scoops or pair with a fuller side.",
    "Overcooked": "Tighten cooking timers to keep texture tender and juicy.",
    "Undercooked": "Verify internal cook temps during peak service rushes.",
    "Slow serving": "Prep key bases ahead or rebalance station workload.",
    "Overpriced": "Review food cost vs perceived value or elevate presentation.",
    "Not fresh": "Reduce batch prep sizes and rotate ingredients more often.",
    "Texture off": "Review batter/rice hydration and resting steps before plating."
  };

  const DEFAULT_MENU = [
    {
      id: "dish-1",
      name: "Paneer Tikka",
      category: "Starters",
      price: 179,
      diet: "veg",
      description: "Smoky char-grilled cottage cheese skewers marinated in spiced yogurt with mint chutney.",
      image: "assets/paneer-tikka.jpg"
    },
    {
      id: "dish-2",
      name: "Butter Chicken",
      category: "Main Course",
      price: 249,
      diet: "non-veg",
      description: "Velvety tomato-butter curry with tender roasted chicken, served with garlic naan.",
      image: "assets/butter-chicken.jpg"
    },
    {
      id: "dish-3",
      name: "Chicken Biryani",
      category: "Biryani",
      price: 199,
      diet: "non-veg",
      description: "Aromatic Hyderabadi dum biryani layered with saffron rice, crisp onions, and cooling raita.",
      image: "assets/chicken-biryani.jpg"
    },
    {
      id: "dish-4",
      name: "Chocolate Brownie",
      category: "Desserts",
      price: 129,
      diet: "veg",
      description: "Warm dark fudge brownie with a soft molten center and vanilla bean ice cream.",
      image: "assets/chocolate-brownie.jpg"
    },
    {
      id: "dish-5",
      name: "Chicken 65",
      category: "Starters",
      price: 189,
      diet: "non-veg",
      description: "Crispy South Indian spiced chicken bites tossed with curry leaves and green chilies.",
      image: "assets/chicken-65.jpg"
    },
    {
      id: "dish-6",
      name: "Fresh Orange Juice",
      category: "Drinks",
      price: 89,
      diet: "veg",
      description: "Chilled cold-pressed orange juice served over crystal ice with fresh mint.",
      image: "assets/fresh-juice.jpg"
    },
    {
      id: "dish-7",
      name: "Veg Fried Rice",
      category: "Main Course",
      price: 149,
      diet: "veg",
      description: "Wok-tossed basmati rice with crisp bell peppers, sweet carrots, peas, and scallions.",
      image: "assets/veg-fried-rice.jpg"
    },
    {
      id: "dish-8",
      name: "Gulab Jamun",
      category: "Desserts",
      price: 79,
      diet: "veg",
      description: "Golden milk dumplings steeped in warm saffron-cardamom syrup with pistachios.",
      image: "assets/gulab-jamun.jpg"
    },
    {
      id: "dish-crispy-corn",
      name: "Crispy Corn",
      category: "Starters",
      price: 159,
      diet: "veg",
      description: "Golden sweet corn tossed with bell peppers, scallions, garlic, and tangy chaat spice.",
      image: "assets/crispy-corn.jpg"
    },
    {
      id: "dish-tandoori-chicken",
      name: "Tandoori Chicken",
      category: "Starters",
      price: 279,
      diet: "non-veg",
      description: "Half chicken marinated in yogurt and Kashmiri chili, roasted smoky in a clay oven.",
      image: "assets/tandoori-chicken.jpg"
    },
    {
      id: "dish-hara-bhara-kabab",
      name: "Hara Bhara Kabab",
      category: "Starters",
      price: 169,
      diet: "veg",
      description: "Pan-seared spinach, green pea, and potato patties served with mint-cilantro chutney.",
      image: "assets/hara-bhara-kabab.jpg"
    },
    {
      id: "dish-garlic-pepper-prawns",
      name: "Garlic Pepper Prawns",
      category: "Starters",
      price: 329,
      diet: "non-veg",
      description: "Succulent prawns wok-tossed in cracked black pepper, roasted garlic, and butter.",
      image: "assets/garlic-pepper-prawns.jpg"
    },
    {
      id: "dish-mutton-dum-biryani",
      name: "Mutton Dum Biryani",
      category: "Biryani",
      price: 329,
      diet: "non-veg",
      description: "Slow-cooked tender goat and saffron basmati rice sealed in aromatic spices with salan.",
      image: ""
    },
    {
      id: "dish-paneer-dum-biryani",
      name: "Paneer Dum Biryani",
      category: "Biryani",
      price: 229,
      diet: "veg",
      description: "Charred spiced paneer layered with fragrant mint-saffron rice and crispy onions.",
      image: ""
    },
    {
      id: "dish-egg-biryani",
      name: "Egg Biryani",
      category: "Biryani",
      price: 179,
      diet: "non-veg",
      description: "Roasted spiced eggs nestled in dum-cooked Hyderabadi basmati rice with cooling raita.",
      image: ""
    },
    {
      id: "dish-veg-hyderabadi-biryani",
      name: "Veg Hyderabadi Biryani",
      category: "Biryani",
      price: 189,
      diet: "veg",
      description: "Seasonal vegetables slow-steamed with whole garam masala, saffron, and rose water.",
      image: ""
    },
    {
      id: "dish-dal-makhani",
      name: "Dal Makhani",
      category: "Main Course",
      price: 199,
      diet: "veg",
      description: "Black lentils slow-simmered overnight with tomatoes, cream, and smoky butter.",
      image: ""
    },
    {
      id: "dish-palak-paneer",
      name: "Palak Paneer",
      category: "Main Course",
      price: 219,
      diet: "veg",
      description: "Soft paneer cubes folded into velvety tempered spinach gravy with toasted garlic.",
      image: ""
    },
    {
      id: "dish-chicken-tikka-masala",
      name: "Chicken Tikka Masala",
      category: "Main Course",
      price: 269,
      diet: "non-veg",
      description: "Flame-grilled chicken tikka simmered in a bold spiced onion-tomato cream masala.",
      image: ""
    },
    {
      id: "dish-garlic-butter-naan",
      name: "Garlic Butter Naan",
      category: "Main Course",
      price: 59,
      diet: "veg",
      description: "Soft tandoor-baked flatbread brushed with melted butter, garlic, and fresh cilantro.",
      image: ""
    },
    {
      id: "dish-rasmalai",
      name: "Rasmalai",
      category: "Desserts",
      price: 109,
      diet: "veg",
      description: "Delicate cheese discs soaked in chilled saffron-cardamom milk with pistachios.",
      image: ""
    },
    {
      id: "dish-mango-kulfi",
      name: "Mango Kulfi",
      category: "Desserts",
      price: 99,
      diet: "veg",
      description: "Dense slow-reduced milk ice cream infused with ripe Alphonso mango pulp.",
      image: ""
    },
    {
      id: "dish-gajar-ka-halwa",
      name: "Gajar Ka Halwa",
      category: "Desserts",
      price: 119,
      diet: "veg",
      description: "Warm slow-cooked carrot pudding in ghee, milk, cardamom, and roasted cashews.",
      image: ""
    },
    {
      id: "dish-classic-tiramisu",
      name: "Classic Tiramisu",
      category: "Desserts",
      price: 179,
      diet: "veg",
      description: "Espresso-soaked sponge layered with whipped mascarpone cream and cocoa dust.",
      image: ""
    },
    {
      id: "dish-mango-lassi",
      name: "Mango Lassi",
      category: "Drinks",
      price: 119,
      diet: "veg",
      description: "Thick chilled yogurt blended with sweet Alphonso mango and a pinch of cardamom.",
      image: ""
    },
    {
      id: "dish-mint-lime-cooler",
      name: "Mint Lime Cooler",
      category: "Drinks",
      price: 89,
      diet: "veg",
      description: "Sparkling limeade crushed with fresh garden mint leaves, black salt, and ice.",
      image: ""
    },
    {
      id: "dish-masala-chai",
      name: "Masala Chai",
      category: "Drinks",
      price: 59,
      diet: "veg",
      description: "Strong Assam black tea simmered with milk, crushed ginger, cardamom, and cloves.",
      image: ""
    },
    {
      id: "dish-cold-coffee",
      name: "Cold Coffee",
      category: "Drinks",
      price: 129,
      diet: "veg",
      description: "Frothy iced espresso blended with chilled milk, vanilla cream, and cocoa drizzle.",
      image: ""
    }
  ];

  function makeDemoReviews() {
    const now = Date.now();
    const hour = 3600 * 1000;
    const day = 24 * hour;
    return [
      {
        id: "demo-1",
        dishId: "dish-5",
        stars: 2,
        aspects: { taste: 3, temperature: 2, portion: 3, value: 2, presentation: 3 },
        tags: ["Too oily", "Served cold"],
        comment: "Flavor idea is good, but pieces came dripping in oil and lukewarm.",
        reviewerName: "Ananya R.",
        table: "T4",
        createdAt: now - 3 * hour,
        isSample: true
      },
      {
        id: "demo-2",
        dishId: "dish-5",
        stars: 2,
        aspects: { taste: 2, temperature: 2, portion: 3, value: 2, presentation: 3 },
        tags: ["Too oily", "Too salty", "Served cold"],
        comment: "A bit soggy instead of crisp and way too salty near the bottom.",
        reviewerName: "Karthik M.",
        table: "T7",
        createdAt: now - 1 * day,
        isSample: true
      },
      {
        id: "demo-3",
        dishId: "dish-5",
        stars: 3,
        aspects: { taste: 3, temperature: 3, portion: 3, value: 3, presentation: 4 },
        tags: ["Too oily", "Nice plating"],
        comment: "Looks great on the plate — just drain excess oil before serving.",
        reviewerName: "Anonymous",
        table: "T2",
        createdAt: now - 2 * day,
        isSample: true
      },
      {
        id: "demo-4",
        dishId: "dish-7",
        stars: 3,
        aspects: { taste: 2, temperature: 4, portion: 2, value: 3, presentation: 3 },
        tags: ["Bland / underseasoned", "Small portion"],
        comment: "Needs stronger wok aroma and a bit more seasoning. Portion felt small for sharing.",
        reviewerName: "Rohan S.",
        table: "T9",
        createdAt: now - 5 * hour,
        isSample: true
      },
      {
        id: "demo-5",
        dishId: "dish-7",
        stars: 2,
        aspects: { taste: 2, temperature: 3, portion: 2, value: 2, presentation: 3 },
        tags: ["Bland / underseasoned", "Overcooked"],
        comment: "Rice grains were slightly mushy and needed soy or garlic punch.",
        reviewerName: "Meera K.",
        table: "T1",
        createdAt: now - 3 * day,
        isSample: true
      },
      {
        id: "demo-6",
        dishId: "dish-6",
        stars: 3,
        aspects: { taste: 4, temperature: 4, portion: 2, value: 2, presentation: 4 },
        tags: ["Fresh ingredients", "Small portion", "Overpriced"],
        comment: "Tastes genuinely fresh, though the glass is mostly ice.",
        reviewerName: "Vikram D.",
        table: "T5",
        createdAt: now - 12 * hour,
        isSample: true
      },
      {
        id: "demo-7",
        dishId: "dish-6",
        stars: 4,
        aspects: { taste: 4, temperature: 5, portion: 3, value: 3, presentation: 4 },
        tags: ["Fresh ingredients", "Nice plating"],
        comment: "Refreshing citrus flavor, maybe reduce the ice slightly.",
        reviewerName: "Priya N.",
        table: "T3",
        createdAt: now - 2 * day,
        isSample: true
      },
      {
        id: "demo-8",
        dishId: "dish-1",
        stars: 5,
        aspects: { taste: 5, temperature: 5, portion: 4, value: 4, presentation: 5 },
        tags: ["Great flavor", "Perfect spice", "Served hot", "Nice plating"],
        comment: "Char and mint chutney were spot on. Easily the best starter we ordered.",
        reviewerName: "Sneha P.",
        table: "T6",
        createdAt: now - 6 * hour,
        isSample: true
      },
      {
        id: "demo-9",
        dishId: "dish-1",
        stars: 4,
        aspects: { taste: 5, temperature: 4, portion: 4, value: 4, presentation: 4 },
        tags: ["Great flavor", "Fresh ingredients"],
        comment: "Soft paneer and balanced smoke.",
        reviewerName: "Dev T.",
        table: "T8",
        createdAt: now - 4 * day,
        isSample: true
      },
      {
        id: "demo-10",
        dishId: "dish-2",
        stars: 5,
        aspects: { taste: 5, temperature: 5, portion: 5, value: 4, presentation: 5 },
        tags: ["Great flavor", "Generous portion", "Served hot"],
        comment: "Rich creamy gravy with zero heaviness. Garlic naan pairing is great.",
        reviewerName: "Aarav J.",
        table: "T4",
        createdAt: now - 8 * hour,
        isSample: true
      },
      {
        id: "demo-11",
        dishId: "dish-2",
        stars: 4,
        aspects: { taste: 4, temperature: 4, portion: 4, value: 4, presentation: 4 },
        tags: ["Great flavor", "Served hot"],
        comment: "Consistently delicious every visit.",
        reviewerName: "Neha G.",
        table: "T2",
        createdAt: now - 3 * day,
        isSample: true
      },
      {
        id: "demo-12",
        dishId: "dish-3",
        stars: 4,
        aspects: { taste: 5, temperature: 4, portion: 5, value: 5, presentation: 4 },
        tags: ["Great flavor", "Generous portion", "Great value"],
        comment: "Fragrant saffron rice and tender chicken. Great portion for the price.",
        reviewerName: "Harsha V.",
        table: "T10",
        createdAt: now - 10 * hour,
        isSample: true
      },
      {
        id: "demo-13",
        dishId: "dish-3",
        stars: 4,
        aspects: { taste: 4, temperature: 4, portion: 4, value: 4, presentation: 4 },
        tags: ["Too spicy", "Great flavor"],
        comment: "Loved the aroma, though spice level ran a little hot for kids.",
        reviewerName: "Kavya L.",
        table: "T7",
        createdAt: now - 5 * day,
        isSample: true
      },
      {
        id: "demo-14",
        dishId: "dish-4",
        stars: 5,
        aspects: { taste: 5, temperature: 5, portion: 4, value: 5, presentation: 5 },
        tags: ["Great flavor", "Served hot", "Great value", "Nice plating"],
        comment: "Molten center with cold ice cream — perfection.",
        reviewerName: "Divya B.",
        table: "T6",
        createdAt: now - 1 * day,
        isSample: true
      },
      {
        id: "demo-15",
        dishId: "dish-8",
        stars: 4,
        aspects: { taste: 4, temperature: 4, portion: 4, value: 4, presentation: 4 },
        tags: ["Great flavor", "Fresh ingredients"],
        comment: "Nice saffron aroma and not overly sweet.",
        reviewerName: "Suresh P.",
        table: "T3",
        createdAt: now - 2 * day,
        isSample: true
      }
    ].map(r => ({ ...r, tags: r.tags.filter(Boolean) }));
  }

  /* =========================== STATE =========================== */

  const EMPTY_RESTAURANT = Object.freeze({
    id: "",
    name: "",
    foods: [],
    reviews: [],
    statuses: {},
    isEmpty: true
  });

  function createInitialState() {
    return {
      activeRestaurantId: "",
      reviewerPrefs: { name: "", table: "" },
      restaurants: {}
    };
  }

  function hasOwnerApproval() {
    return Boolean(currentUser && (isPrimaryAdminUser(currentUser) || (currentUser.emailVerified && myOwnerAccess.isApproved && !myOwnerAccess.isSuspended)));
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.restaurants && typeof parsed.activeRestaurantId === "string") {
          return parsed;
        }
      }
    } catch (err) {
      console.warn("Unable to read saved data; starting fresh.", err);
    }
    return createInitialState();
  }

  let state = loadState();
  let activeView = "rate";
  let selectedCategory = "All";
  let selectedDiet = "all";
  let actionFilter = "open";
  let activeTagFilter = "";
  let editingDishId = null;

  // Rating modal draft
  let modalDishId = null;
  let draftStars = 0;
  let draftAspects = {};
  let draftTags = new Set();

  // QR scanner instance
  let scanner = null;
  let scannerRunning = false;

  // Dish photo upload draft & restaurant modal state
  let draftDishImageData = "";
  let draftDishImageCleared = false;
  let editingRestaurantId = null;
  let pendingDeleteRestId = null;

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      // Fallback: strip large base64 images from local cache copy (cloud Firestore keeps full images)
      try {
        const slim = {
          ...state,
          restaurants: Object.fromEntries(
            Object.entries(state.restaurants).map(([rid, r]) => [
              rid,
              {
                ...r,
                foods: (r.foods || []).map(f =>
                  f && typeof f.image === "string" && f.image.startsWith("data:")
                    ? { ...f, image: "" }
                    : f
                )
              }
            ])
          )
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
      } catch (_) {
        showToast("Storage full — export a JSON backup to save your data.", "error");
      }
    }
  }

  function getActiveRestaurant() {
    if (state.activeRestaurantId && state.restaurants[state.activeRestaurantId]) {
      return state.restaurants[state.activeRestaurantId];
    }
    const firstId = Object.keys(state.restaurants)[0];
    if (firstId) {
      state.activeRestaurantId = firstId;
      return state.restaurants[firstId];
    }
    return EMPTY_RESTAURANT;
  }

  /* =========================== UTILITIES =========================== */

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeImageUrl(url) {
    if (!url) return "";
    const trimmed = String(url).trim();
    if (trimmed.length <= 200 && /^assets\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(trimmed)) return trimmed;
    if (
      trimmed.length <= 2048 &&
      /^https:\/\/[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+(:[1-9][0-9]{0,4})?(\/[^ \t\r\n"'<>\\`]*)?$/.test(trimmed)
    ) {
      return trimmed;
    }
    if (
      trimmed.length >= 30 &&
      trimmed.length <= 220000 &&
      /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
    ) {
      return trimmed;
    }
    return "";
  }

  function slugify(str) {
    const raw = String(str || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "my-restaurant";
    return raw.length < 2 ? `${raw}-1` : raw;
  }

  function formatRelativeTime(timestamp) {
    const diffMs = Date.now() - Number(timestamp || Date.now());
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}d ago`;
    return new Date(timestamp).toLocaleDateString();
  }

  function average(nums) {
    if (!nums.length) return 0;
    return nums.reduce((a, b) => a + b, 0) / nums.length;
  }

  function scoreTone(val) {
    if (val >= 4.0) return "good";
    if (val >= 3.2) return "amber";
    return "warn";
  }

  function syncRmsBridge() {
    window.__dineflowToast = showToast;
    window.__dineflowSwitchView = switchView;
    window.__dineflowUpdateOrderStatus = (oid, st) => updateOrderStatus(oid, st);
    window.__dineflowOpenPosBill = bill => openPosBillModal(bill);
    window.__dineflowGetActiveUpi = rid => getActiveUpiDetails(rid);
    window.__dineflowMaskUpiId = upiId => maskUpiId(upiId);
    window.__dineflowBuildRatingLink = (rid, tbl, items, billNo) => buildRatingLinkForBill(rid, tbl, items, billNo);
    window.__dineflowBuildUpiUri = args => buildUpiUri(args);
    if (window.__dineflowRMS && typeof window.__dineflowRMS.syncContext === "function") {
      const rest = getActiveRestaurant();
      window.__dineflowRMS.syncContext({
        restaurantId: rest.isEmpty ? "" : rest.id,
        restaurantOwnerId: rest.ownerId || "",
        restaurantName: rest.name || "DineFlow",
        isOwner: isCurrentUserOwner(),
        dishes: rest.foods || [],
        orders: ownerOrders || [],
        reviews: rest.reviews || [],
        uiConfig: rest.uiConfig || null
      });
    }
  }

  function showToast(message, type = "info", actionLabel = "", onAction = null) {
    const region = document.getElementById("toastRegion");
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    const span = document.createElement("span");
    const tr = typeof window.__dineflowT === "function" ? window.__dineflowT : s => s;
    span.textContent = tr(message);
    toast.appendChild(span);

    const dismiss = () => {
      if (toast.classList.contains("is-leaving")) return;
      toast.classList.add("is-leaving");
      setTimeout(() => toast.remove(), 220);
    };

    if (actionLabel && typeof onAction === "function") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toast-action";
      btn.textContent = actionLabel;
      btn.addEventListener("click", () => {
        onAction();
        dismiss();
      });
      toast.appendChild(btn);
    }

    region.appendChild(toast);
    setTimeout(dismiss, 4000);
  }

  function animateNumberEl(el, target, { decimals = 0, duration = 520 } = {}) {
    if (!el) return;
    if (!Number.isFinite(target)) {
      el.textContent = "—";
      return;
    }
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || target === 0) {
      el.textContent = target.toFixed(decimals);
      return;
    }
    const startVal = 0;
    const startTime = performance.now();
    const tick = now => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = startVal + (target - startVal) * eased;
      el.textContent = current.toFixed(decimals);
      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        el.textContent = target.toFixed(decimals);
      }
    };
    requestAnimationFrame(tick);
  }

  function replayClocheSvg(svg) {
    if (!svg) return;
    svg.classList.remove("is-playing");
    void svg.getBoundingClientRect();
    svg.classList.add("is-playing");
  }

  function initSplashScreen() {
    const welcomeLogoBtn = document.getElementById("welcomeLogoBtn");
    if (welcomeLogoBtn && !welcomeLogoBtn.dataset.wired) {
      welcomeLogoBtn.dataset.wired = "1";
      welcomeLogoBtn.addEventListener("click", () => {
        replayClocheSvg(welcomeLogoBtn.querySelector(".df-cloche-svg"));
      });
    }

    const splash = document.getElementById("dfSplash");
    if (!splash) return;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let seen = false;
    try {
      seen = sessionStorage.getItem("df_splash_seen_v62") === "1";
    } catch (_) {}
    if (reduced || seen) {
      splash.classList.add("is-hidden");
      return;
    }
    try {
      sessionStorage.setItem("df_splash_seen_v62", "1");
    } catch (_) {}
    setTimeout(() => {
      splash.classList.add("is-leaving");
      setTimeout(() => {
        splash.classList.add("is-hidden");
        splash.classList.remove("is-leaving");
      }, 360);
    }, 1450);
  }

  function dishInitials(name) {
    return String(name || "?")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(w => w[0].toUpperCase())
      .join("");
  }

  function categorySlug(category) {
    const c = String(category || "").toLowerCase();
    if (c.includes("biryani")) return "biryani";
    if (c.includes("main")) return "main-course";
    if (c.includes("dessert")) return "desserts";
    if (c.includes("drink") || c.includes("bev")) return "drinks";
    if (c.includes("starter") || c.includes("appetizer")) return "starters";
    return "default";
  }

  function categorySvgIcon(slug) {
    switch (slug) {
      case "biryani":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M6 12v3a5 5 0 0 0 5 5h2a5 5 0 0 0 5-5v-3"/><path d="M3 12h18"/><path d="M9 9c0-1.5 1-2 1-3.5"/><path d="M14 9c0-1.5 1-2 1-3.5"/><path d="M7.5 12a4.5 4.5 0 0 1 9 0"/></svg>`;
      case "main-course":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16h16"/><path d="M5 16a7 7 0 0 1 14 0"/><circle cx="12" cy="7.5" r="1.5"/><path d="M3 19h18"/></svg>`;
      case "desserts":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13h14v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5Z"/><path d="M5 13c1.5 1.5 3.2 1.5 4.7 0 1.5 1.5 3.1 1.5 4.6 0 1.5 1.5 3.2 1.5 4.7 0"/><path d="M7 13a5 5 0 0 1 10 0"/><circle cx="12" cy="6" r="1.8"/></svg>`;
      case "drinks":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 7h11l-1.3 12.2a2 2 0 0 1-2 1.8H9.8a2 2 0 0 1-2-1.8L6.5 7Z"/><path d="M7 11.5h10"/><path d="M13 7l2-3.5 3-.5"/><circle cx="10.5" cy="15.2" r=".9"/><circle cx="13.8" cy="14" r=".7"/></svg>`;
      case "starters":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19 19 5"/><circle cx="9.5" cy="14.5" r="2.2"/><circle cx="14.5" cy="9.5" r="2.2"/><path d="M16.5 4.5 19.5 7.5"/><path d="M4.5 16.5 7.5 19.5"/></svg>`;
      default:
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="4"/><path d="M3 7v10"/><path d="M21 7v10"/></svg>`;
    }
  }

  function renderFallbackNodeHtml(fallbackClass, name, category) {
    const slug = categorySlug(category);
    const icon = categorySvgIcon(slug);
    const isFullCard = fallbackClass === "food-fallback-art";
    if (!isFullCard) {
      return `<div class="${fallbackClass} cat-${slug}" aria-hidden="true">${icon}</div>`;
    }
    const label = escapeHtml(category || "Chef Special");
    const dishTitle = escapeHtml(name || "");
    return `
      <div class="food-fallback-art cat-${slug}" aria-hidden="true">
        <div class="fallback-icon-ring">${icon}</div>
        <span class="fallback-cat-label">${label}</span>
        ${dishTitle ? `<span class="fallback-dish-name">${dishTitle}</span>` : ""}
      </div>
    `;
  }

  function dishMediaHtml(food, className, fallbackClass) {
    const src = safeImageUrl(food.image);
    if (!src) {
      return renderFallbackNodeHtml(fallbackClass, food.name, food.category);
    }
    return `<img src="${escapeHtml(src)}" alt="${escapeHtml(food.name)}" class="${className}" loading="lazy" decoding="async" data-fallback-initials="${escapeHtml(dishInitials(food.name))}" data-fallback-class="${fallbackClass}" data-fallback-category="${escapeHtml(food.category || "")}" data-fallback-name="${escapeHtml(food.name || "")}">`;
  }

  // Global error handler for broken external user-entered images
  document.addEventListener("error", event => {
    const img = event.target;
    if (img && img.tagName === "IMG" && img.dataset.fallbackInitials) {
      const wrap = document.createElement("div");
      wrap.innerHTML = renderFallbackNodeHtml(
        img.dataset.fallbackClass || "food-fallback-art",
        img.dataset.fallbackName || "",
        img.dataset.fallbackCategory || ""
      ).trim();
      const replacement = wrap.firstElementChild;
      if (replacement) img.replaceWith(replacement);
    }
  }, true);

  /* =========================== ANALYTICS ENGINE =========================== */

  function analyzeRestaurant(rest) {
    const reviewsByDish = new Map();
    const overallAspectBuckets = {};
    ASPECTS.forEach(a => { overallAspectBuckets[a.key] = []; });

    const issueCounts = {};
    const praiseCounts = {};

    for (const rev of rest.reviews) {
      if (!reviewsByDish.has(rev.dishId)) reviewsByDish.set(rev.dishId, []);
      reviewsByDish.get(rev.dishId).push(rev);

      if (rev.aspects) {
        ASPECTS.forEach(a => {
          const val = Number(rev.aspects[a.key]);
          if (val >= 1 && val <= 5) overallAspectBuckets[a.key].push(val);
        });
      }

      if (Array.isArray(rev.tags)) {
        for (const t of new Set(rev.tags)) {
          if (ISSUE_TAGS.includes(t)) {
            issueCounts[t] = (issueCounts[t] || 0) + 1;
          } else if (PRAISE_TAGS.includes(t)) {
            praiseCounts[t] = (praiseCounts[t] || 0) + 1;
          }
        }
      }
    }

    const dishStats = rest.foods.map(food => {
      const list = reviewsByDish.get(food.id) || [];
      const count = list.length;
      const avg = count ? average(list.map(r => r.stars)) : null;

      const aspectAvg = {};
      let weakestAspect = null;
      ASPECTS.forEach(a => {
        const vals = list
          .map(r => Number(r.aspects?.[a.key]))
          .filter(v => v >= 1 && v <= 5);
        if (vals.length) {
          aspectAvg[a.key] = average(vals);
          if (!weakestAspect || aspectAvg[a.key] < weakestAspect.score) {
            weakestAspect = { key: a.key, label: a.label, score: aspectAvg[a.key], advice: a.advice };
          }
        }
      });

      const dishIssueCounts = {};
      const dishPraiseCounts = {};
      list.forEach(r => {
        new Set(r.tags || []).forEach(t => {
          if (ISSUE_TAGS.includes(t)) dishIssueCounts[t] = (dishIssueCounts[t] || 0) + 1;
          else if (PRAISE_TAGS.includes(t)) dishPraiseCounts[t] = (dishPraiseCounts[t] || 0) + 1;
        });
      });

      const topIssues = Object.entries(dishIssueCounts).sort((a, b) => b[1] - a[1]);
      const topPraises = Object.entries(dishPraiseCounts).sort((a, b) => b[1] - a[1]);
      const totalIssueMentions = topIssues.reduce((sum, [, c]) => sum + c, 0);

      const needsAttention = count > 0 && (avg < 3.8 || totalIssueMentions >= 2);
      const isUrgent = count > 0 && (avg < 3.2 || (topIssues[0]?.[1] >= 2 && avg < 3.7));
      const rawStatus = food.status || rest.statuses?.[food.id] || "open";
      const hasNewerLowRating = rawStatus === "resolved" && list.some(r => r.stars <= 3 && r.createdAt > (food.updatedAt || 0));
      const ownerStatus = hasNewerLowRating ? "open" : rawStatus;

      // Urgency score: higher = address first
      const urgencyScore = count === 0
        ? -1
        : (5 - avg) * 2.2 + totalIssueMentions * 0.6 + (weakestAspect && weakestAspect.score < 3.0 ? 1.5 : 0);

      // Build plain-English recommendation from real signals
      let diagnosis = "";
      if (count === 0) {
        diagnosis = "No feedback collected yet. Encourage diners to scan the table QR after trying this dish.";
      } else if (isUrgent || needsAttention) {
        const parts = [`Averaging ${avg.toFixed(1)}★ across ${count} review${count > 1 ? "s" : ""}.`];
        if (topIssues.length) {
          const topList = topIssues.slice(0, 2).map(([tag, c]) => `"${tag}" (${c}×)`).join(" and ");
          parts.push(`Diners flagged ${topList}.`);
        }
        if (weakestAspect && weakestAspect.score < 3.8) {
          parts.push(`Lowest kitchen score is ${weakestAspect.label} at ${weakestAspect.score.toFixed(1)}/5.`);
        }
        const tip = topIssues.length && TAG_ADVICE[topIssues[0][0]]
          ? TAG_ADVICE[topIssues[0][0]]
          : weakestAspect?.advice || "Review recent comments and run a quick kitchen taste test.";
        parts.push(`Next step: ${tip}`);
        diagnosis = parts.join(" ");
      } else {
        const praise = topPraises.length ? ` Known for "${topPraises[0][0]}".` : "";
        diagnosis = `Performing well at ${avg.toFixed(1)}★ across ${count} review${count > 1 ? "s" : ""}.${praise} Keep quality consistent and feature it on recommendations.`;
      }

      return {
        food,
        reviews: list,
        count,
        avg,
        aspectAvg,
        weakestAspect,
        topIssues,
        topPraises,
        totalIssueMentions,
        needsAttention,
        isUrgent,
        ownerStatus,
        urgencyScore,
        diagnosis
      };
    });

    const overallAspectScores = ASPECTS.map(a => {
      const vals = overallAspectBuckets[a.key];
      return {
        ...a,
        avg: vals.length ? average(vals) : null,
        count: vals.length
      };
    });

    const ratedAspects = overallAspectScores.filter(a => a.avg !== null);
    const weakestOverallAspect = ratedAspects.length
      ? [...ratedAspects].sort((a, b) => a.avg - b.avg)[0]
      : null;

    const overallAvg = rest.reviews.length
      ? average(rest.reviews.map(r => r.stars))
      : null;

    const dishesRated = dishStats.filter(d => d.count > 0).length;
    const dishesNeedingFocus = dishStats.filter(d => d.needsAttention && d.ownerStatus !== "resolved").length;

    return {
      dishStats,
      overallAvg,
      totalReviews: rest.reviews.length,
      dishesRated,
      dishesNeedingFocus,
      overallAspectScores,
      weakestOverallAspect,
      topIssues: Object.entries(issueCounts).sort((a, b) => b[1] - a[1]),
      topPraises: Object.entries(praiseCounts).sort((a, b) => b[1] - a[1])
    };
  }

  /* =========================== ROLE & VISIBILITY =========================== */

  const sessionSubmittedDishes = new Set();
  let qrCustomerLocked = false;
  let previewFromMode = "";

  function isEffectiveAdmin() {
    return Boolean(
      currentUser && (isPrimaryAdminUser(currentUser) || window.__dineflowAccounts?.isDelegatedAdmin?.())
    );
  }

  function getAppMode() {
    if (previewFromMode && currentUser) return "qr-customer";
    if (isEffectiveAdmin()) return "admin";
    if (currentUser && (isCurrentUserOwner() || hasOwnerApproval())) return "owner";
    if (qrCustomerLocked && getActiveRestaurant().id) return "qr-customer";
    return "auth-gate";
  }

  function applyAppModeUi() {
    const mode = getAppMode();
    document.body.dataset.appMode = mode;
    document.body.dataset.previewFrom = previewFromMode || "";
    const qrBanner = document.getElementById("qrOnlyBanner");
    if (qrBanner) qrBanner.hidden = mode !== "qr-customer";
    const previewBar = document.getElementById("dfPreviewBar");
    const previewExitBtn = document.getElementById("dfExitPreviewBtn");
    const previewText = document.getElementById("dfPreviewBarText");
    if (previewBar) {
      previewBar.hidden = !previewFromMode;
      if (previewText) previewText.textContent = "Viewing Customer Mode";
      if (previewExitBtn) {
        previewExitBtn.textContent = previewFromMode === "admin" ? "Back to Admin Mode" : "Back to Owner Mode";
      }
    }
    const mobileTabLabel = document.getElementById("mobileAccountTabLabel");
    if (mobileTabLabel) {
      mobileTabLabel.textContent = mode === "qr-customer" ? "Ratings" : currentUser ? "Account" : "Login";
    }
    const drawerLogoutBtn = document.getElementById("drawerLogoutBtn");
    if (drawerLogoutBtn) drawerLogoutBtn.hidden = !currentUser;
    window.__dineflowAccounts?.syncDrawerModeSwitcher?.();
    return mode;
  }

  window.__dineflowGetMode = () => getAppMode();
  window.__dineflowApplyModeUi = () => applyAppModeUi();
  window.__dineflowCanOwner = () => Boolean(currentUser && (isCurrentUserOwner() || hasOwnerApproval()));
  window.__dineflowNavigate = viewName => switchView(viewName);
  window.__dineflowOpenPreviewCustomer = () => {
    if (!currentUser) return;
    const base = isEffectiveAdmin() ? "admin" : (isCurrentUserOwner() || hasOwnerApproval()) ? "owner" : "";
    if (!base) return;
    previewFromMode = base;
    applyAppModeUi();
    switchView("rate");
    showToast("Previewing Customer Mode", "info");
  };
  window.__dineflowExitPreview = () => {
    if (!previewFromMode) return;
    const back = previewFromMode;
    previewFromMode = "";
    applyAppModeUi();
    switchView(back === "admin" ? "admin-hub" : "insights");
  };
  window.__dineflowSetMode = target => {
    if (typeof closeNavDrawer === "function") closeNavDrawer();
    if (target === "customer") {
      if (currentUser && (isEffectiveAdmin() || isCurrentUserOwner() || hasOwnerApproval())) {
        window.__dineflowOpenPreviewCustomer();
      } else {
        window.__dineflowAccounts?.selectLoginMode?.("customer");
        switchView("owner-auth");
      }
      return;
    }
    if (target === "admin") {
      if (isEffectiveAdmin()) {
        previewFromMode = "";
        applyAppModeUi();
        switchView("admin-hub");
      } else {
        window.__dineflowAccounts?.selectLoginMode?.("admin");
        switchView("owner-auth");
        showToast("Sign in with an authorized Admin email.", "info");
      }
      return;
    }
    if (target === "owner") {
      if (currentUser && (isCurrentUserOwner() || hasOwnerApproval())) {
        previewFromMode = "";
        applyAppModeUi();
        switchView("insights");
      } else {
        window.__dineflowAccounts?.selectLoginMode?.("owner");
        switchView("owner-auth");
        showToast("Sign in with your approved restaurant owner account.", "info");
      }
    }
  };

  function isCurrentUserOwner(restaurantId = null) {
    const rest = restaurantId ? state.restaurants[restaurantId] : getActiveRestaurant();
    if (!rest || !currentUser) return false;
    const cloudRest = cloudRestaurants[rest.id];
    if (cloudRest) {
      return cloudRest.ownerId === currentUser.uid;
    }
    return false;
  }

  function applyOwnerOnlyVisibility(ownerMode) {
    document.querySelectorAll("[data-owner-only]").forEach(el => {
      el.hidden = !ownerMode;
    });
    if (typeof updateUpiBar === "function") updateUpiBar();
    document.querySelectorAll("[data-customer-only]").forEach(el => {
      el.hidden = ownerMode;
    });
    if (!ownerMode) {
      const sortEl = document.getElementById("sortSelect");
      if (sortEl && (sortEl.value === "highest" || sortEl.value === "lowest")) {
        sortEl.value = "default";
      }
    }
    applyAppModeUi();
  }

  /* =========================== NAVIGATION & ANDROID BACK =========================== */

  const ALL_MODAL_IDS = [
    "ratingModal",
    "customDishModal",
    "editRestaurantModal",
    "deleteRestaurantModal",
    "orderModal",
    "myOrdersModal",
    "payModal",
    "billModal",
    "notifModal",
    "reportModal",
    "navDrawer",
    "nutritionModal",
    "nutritionEditModal",
    "appUpdateModal",
    "logoutConfirmModal",
    "accessRevokedModal",
    "tableServiceModal",
    "alertOverlayModal"
  ];
  let openModalStack = [];
  let navSuppressPush = false;

  function isModalVisible(modalId) {
    const el = document.getElementById(modalId);
    return Boolean(el && !el.hidden);
  }

  function getOpenModalIds() {
    const visible = ALL_MODAL_IDS.filter(isModalVisible);
    const ordered = openModalStack.filter(id => visible.includes(id));
    visible.forEach(id => {
      if (!ordered.includes(id)) ordered.push(id);
    });
    return ordered;
  }

  function syncBodyModalLock() {
    const hasAny = ALL_MODAL_IDS.some(isModalVisible);
    document.body.classList.toggle("modal-open", hasAny);
    document.body.style.overflow = hasAny ? "hidden" : "";
  }

  function buildNavUrl(viewName) {
    const search = window.location.search || "";
    const hash = viewName ? `#${encodeURIComponent(viewName)}` : "";
    return `${window.location.pathname}${search}${hash}`;
  }

  function pushModalHistory(modalId) {
    openModalStack = openModalStack.filter(id => id !== modalId);
    openModalStack.push(modalId);
    if (navSuppressPush) return;
    try {
      const curState = window.history.state;
      // Live updates (e.g. billModal refreshing on snapshot) must never push duplicates
      if (curState && curState.dfNav && curState.modal === modalId) return;
      const nextState = { dfNav: true, view: activeView, modal: modalId };
      // If chaining from a just-closed modal, replace its entry instead of stacking a ghost entry
      if (curState && curState.dfNav && curState.modal && !isModalVisible(curState.modal)) {
        window.history.replaceState(nextState, "", buildNavUrl(activeView));
      } else {
        window.history.pushState(nextState, "", buildNavUrl(activeView));
      }
    } catch (_) {}
  }

  function popModalHistoryIfTop(modalId, opts = null) {
    openModalStack = openModalStack.filter(id => id !== modalId);
    const skipPop = Boolean(opts && opts.skipHistoryPop === true);
    if (navSuppressPush || skipPop) return;
    try {
      const curState = window.history.state;
      if (curState && curState.dfNav && curState.modal === modalId) {
        window.history.back();
      }
    } catch (_) {}
  }

  function closeModalById(modalId, opts = null) {
    const closeOpts = opts || { skipHistoryPop: true };
    switch (modalId) {
      case "ratingModal": closeRatingModal(closeOpts); break;
      case "customDishModal": closeCustomDishModal(closeOpts); break;
      case "editRestaurantModal": closeEditRestaurantModal(closeOpts); break;
      case "deleteRestaurantModal": closeDeleteRestaurantModal(closeOpts); break;
      case "orderModal": closeOrderModal(closeOpts); break;
      case "myOrdersModal": closeMyOrdersModal(closeOpts); break;
      case "payModal": closePayModal(closeOpts); break;
      case "billModal": closeBillModal(closeOpts); break;
      case "notifModal": closeNotifModal(closeOpts); break;
      case "reportModal": closeReportModal(closeOpts); break;
      case "navDrawer": closeNavDrawer(closeOpts); break;
      case "nutritionModal": closeNutritionModal(closeOpts); break;
      case "nutritionEditModal": closeNutritionEditModal(closeOpts); break;
      case "appUpdateModal": closeAppUpdateModal(closeOpts); break;
      case "logoutConfirmModal": {
        const m = document.getElementById("logoutConfirmModal");
        if (m) { m.hidden = true; m.setAttribute("aria-hidden", "true"); }
        break;
      }
      case "accessRevokedModal": {
        const m = document.getElementById("accessRevokedModal");
        if (m) { m.hidden = true; m.setAttribute("aria-hidden", "true"); }
        break;
      }
      case "tableServiceModal": {
        const m = document.getElementById("tableServiceModal");
        if (m) { m.hidden = true; m.setAttribute("aria-hidden", "true"); }
        break;
      }
      case "alertOverlayModal": {
        dismissAlertOverlay();
        break;
      }
      default: break;
    }
  }

  function openNavDrawer() {
    const drawer = document.getElementById("navDrawer");
    if (!drawer) return;
    drawer.hidden = false;
    drawer.setAttribute("aria-hidden", "false");
    requestAnimationFrame(() => drawer.classList.add("is-open"));
    const menuBtn = document.getElementById("mobileMenuBtn");
    const moreBtn = document.getElementById("mobileMoreTab");
    if (menuBtn) menuBtn.setAttribute("aria-expanded", "true");
    if (moreBtn) moreBtn.setAttribute("aria-expanded", "true");
    pushModalHistory("navDrawer");
    syncBodyModalLock();
  }

  function closeNavDrawer(opts = null) {
    const drawer = document.getElementById("navDrawer");
    if (!drawer || drawer.hidden) return;
    drawer.classList.remove("is-open");
    drawer.hidden = true;
    drawer.setAttribute("aria-hidden", "true");
    const menuBtn = document.getElementById("mobileMenuBtn");
    const moreBtn = document.getElementById("mobileMoreTab");
    if (menuBtn) menuBtn.setAttribute("aria-expanded", "false");
    if (moreBtn) moreBtn.setAttribute("aria-expanded", "false");
    popModalHistoryIfTop("navDrawer", opts);
    syncBodyModalLock();
  }

  function closeTopmostModal() {
    const openIds = getOpenModalIds();
    if (!openIds.length) return false;
    const topId = openIds[openIds.length - 1];
    closeModalById(topId, { skipHistoryPop: false });
    return true;
  }

  function handlePopState(event) {
    const nextState = event && event.state && event.state.dfNav ? event.state : null;
    const targetModal = nextState ? nextState.modal || null : null;
    const hashView = (window.location.hash || "").replace(/^#/, "").trim();
    const validViews = new Set(["rate", "discover", "map", "favorites", "insights", "orders", "menu", "qr", "owner-auth", "customer-auth"]);
    const targetView = nextState && validViews.has(nextState.view)
      ? nextState.view
      : (validViews.has(hashView) ? hashView : "rate");

    navSuppressPush = true;
    try {
      // Dismiss any open modal not matching the popped history state
      const openIds = getOpenModalIds();
      openIds.forEach(id => {
        if (id !== targetModal) {
          closeModalById(id, { skipHistoryPop: true });
        }
      });
      if (targetView !== activeView) {
        switchView(targetView, { fromPopState: true });
      }
      syncBodyModalLock();
    } finally {
      navSuppressPush = false;
    }
  }

  function switchView(viewName, opts = {}) {
    const fromPopState = Boolean(opts && opts.fromPopState);
    const replace = Boolean(opts && opts.replace);
    const mode = applyAppModeUi();

    // Never allow browsing other owners' restaurants via Discover, Map, or Saved directory
    if (viewName === "discover" || viewName === "map" || viewName === "favorites") {
      viewName = mode === "admin" ? "admin-hub" : mode === "owner" || mode === "qr-customer" ? "rate" : "owner-auth";
    }

    // Normal launch without QR: only Owner/Admin Login Portal or Camera QR Scanner allowed
    if (mode === "auth-gate" && viewName !== "owner-auth" && viewName !== "qr") {
      viewName = "owner-auth";
    }

    // Customer QR session: strictly menu/ordering, QR scan, and Bill ID / dish ratings
    if (mode === "qr-customer" && !["rate", "qr", "customer-auth"].includes(viewName)) {
      viewName = "rate";
    }

    const rmsOwnerViews = new Set(["insights", "menu", "orders", "pos", "inventory", "expenses", "customers", "tables", "staff", "customize", "backups", "admin-hub"]);
    if (viewName === "admin-hub" && !isEffectiveAdmin()) {
      showToast("Admin access required.", "error");
      viewName = mode === "qr-customer" ? "rate" : "owner-auth";
    }
    if (viewName === "customize" && !isEffectiveAdmin() && !isCurrentUserOwner() && !hasOwnerApproval()) {
      showToast("Owner or Admin account required to access Design Studio.", "error");
      viewName = mode === "qr-customer" ? "rate" : "owner-auth";
    }
    if (rmsOwnerViews.has(viewName) && viewName !== "admin-hub" && viewName !== "customize" && !isCurrentUserOwner()) {
      showToast("Only the restaurant owner can access management views.", "info");
      viewName = mode === "qr-customer" ? "rate" : "owner-auth";
    }
    activeView = viewName;
    document.querySelectorAll(".view").forEach(v => {
      v.classList.toggle("active", v.id === `view-${viewName}`);
    });
    const drawerOnlyForOwner = new Set(["discover", "map", "favorites", "qr", "owner-auth", "customer-auth", "pos", "inventory", "expenses", "customers", "tables", "staff", "customize", "backups"]);
    document.querySelectorAll(".nav-tab, .bottom-tab, .nav-drawer-item").forEach(btn => {
      const isMatch = btn.dataset.view === viewName ||
        (btn.id === "mobileAccountTab" && (viewName === "owner-auth" || viewName === "customer-auth")) ||
        (btn.id === "mobileMoreTab" && drawerOnlyForOwner.has(viewName));
      btn.classList.toggle("active", isMatch);
    });
    if (viewName === "insights") renderInsights();
    if (viewName === "orders") renderOrdersView();
    if (viewName === "menu") renderMenuManager();
    if (viewName === "qr") renderQrView();
    if (viewName === "discover") renderDiscoverView();
    if (viewName === "favorites") renderFavoritesView();
    if (viewName === "map") renderMapView();
    if (viewName === "admin-hub" && window.__dineflowAccounts?.openAdminHub) window.__dineflowAccounts.openAdminHub();
    if (viewName === "owner-auth" || viewName === "customer-auth") {
      renderAuthPages();
      if (viewName === "customer-auth") renderMyReviewsSection();
      if (viewName === "owner-auth") renderAdminReportsQueue();
    }
    renderCartBar();
    syncRmsBridge();
    window.scrollTo({ top: 0, behavior: "auto" });

    if (!fromPopState && !navSuppressPush) {
      try {
        const curState = window.history.state;
        const alreadyThere = curState && curState.dfNav && curState.view === viewName && !curState.modal;
        const nextState = { dfNav: true, view: viewName, modal: null };
        if (replace || (curState && curState.dfNav && curState.modal && !isModalVisible(curState.modal))) {
          window.history.replaceState(nextState, "", buildNavUrl(viewName));
        } else if (!alreadyThere) {
          window.history.pushState(nextState, "", buildNavUrl(viewName));
        }
      } catch (_) {}
    }
  }

  function updateOrderBadges() {
    const ownerMode = isCurrentUserOwner();
    const pendingCount = ownerMode
      ? ownerOrders.filter(o => o.status === "pending" || isOrderClaimed(o)).length
      : 0;
    ["desktopOrdersBadge", "mobileOrdersBadge", "drawerOrdersBadge"].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = String(pendingCount);
      el.hidden = pendingCount === 0;
    });

    const myActive = customerOrders.filter(o => o.status === "pending" || o.status === "preparing" || o.status === "ready").length;
    const myBadge = document.getElementById("myOrdersBadge");
    if (myBadge) {
      myBadge.textContent = String(myActive);
      myBadge.hidden = myActive === 0;
    }
  }

  /* =========================== RENDER: HEADER & BADGES =========================== */

  function renderHeaderAndBadges() {
    const rest = getActiveRestaurant();
    const isEmpty = Boolean(rest.isEmpty || !rest.id);
    const ownerMode = !isEmpty && isCurrentUserOwner();
    applyOwnerOnlyVisibility(ownerMode);

    const welcomeEl = document.getElementById("noRestaurantWelcome");
    const heroEl = document.getElementById("rateHeroBanner");
    const controlsEl = document.querySelector("#view-rate .catalog-controls");
    const featuredEl = document.getElementById("featuredDishSlot");
    const menuHeadEl = document.querySelector("#view-rate .section-header-row");
    const menuGridEl = document.getElementById("menuGrid");
    const bannerEl = document.getElementById("billRateBanner");
    if (welcomeEl) welcomeEl.hidden = !isEmpty;
    if (heroEl) heroEl.hidden = isEmpty;
    if (controlsEl) controlsEl.hidden = isEmpty || (billRateDishIds.size > 0 && !showFullMenuOverride);
    if (featuredEl && isEmpty) featuredEl.hidden = true;
    if (bannerEl && isEmpty) bannerEl.hidden = true;
    if (menuHeadEl) menuHeadEl.hidden = isEmpty;
    if (menuGridEl) menuGridEl.hidden = isEmpty;

    document.getElementById("headerRestaurantName").textContent = isEmpty ? "Select Restaurant" : rest.name;
    const drawerRestEl = document.getElementById("drawerRestaurantName");
    if (drawerRestEl) drawerRestEl.textContent = isEmpty ? "Select Restaurant" : rest.name;
    const drawerRoleEl = document.getElementById("navDrawerRoleLabel");
    if (drawerRoleEl) {
      drawerRoleEl.textContent = ownerMode ? "Owner Mode" : (currentUser ? "Customer Account" : "Guest View");
    }
    document.getElementById("heroRestaurantSubtitle").textContent = ownerMode
      ? `${rest.name} · Owner & Menu View`
      : (isEmpty ? "DineFlow · Dine-in Feedback" : `${rest.name} · Private Dish Feedback`);
    document.getElementById("insightsRestaurantName").textContent = isEmpty ? "DineFlow" : rest.name;
    document.getElementById("menuMgrRestaurantName").textContent = isEmpty ? "DineFlow" : rest.name;
    const ordersRestName = document.getElementById("ordersRestaurantName");
    if (ordersRestName) ordersRestName.textContent = isEmpty ? "DineFlow" : rest.name;

    const lead = document.getElementById("heroLeadText");
    if (lead) {
      lead.textContent = ownerMode
        ? "Manage your menu, live table orders, and private customer reviews and insights."
        : "Order food straight from your table and see ratings from previous customers. Written feedback remains private to the restaurant owner.";
    }
    const roleStrip = document.getElementById("heroRoleEntryStrip");
    if (roleStrip) roleStrip.hidden = ownerMode;

    updateOrderBadges();
    updateNotifBell();
    updateUpiBar();

    if (!ownerMode) {
      ["desktopAlertBadge", "mobileAlertBadge", "drawerAlertBadge"].forEach(id => {
        const badge = document.getElementById(id);
        if (!badge) return;
        badge.textContent = "0";
        badge.hidden = true;
      });
      if (activeView === "insights" || activeView === "menu" || activeView === "orders") {
        switchView("rate");
      }
      return;
    }

    const analysis = analyzeRestaurant(rest);
    const count = analysis.dishesNeedingFocus;
    ["desktopAlertBadge", "mobileAlertBadge", "drawerAlertBadge"].forEach(id => {
      const badge = document.getElementById(id);
      if (!badge) return;
      badge.textContent = String(count);
      badge.hidden = count === 0;
    });

    document.getElementById("heroAvgRating").textContent =
      analysis.overallAvg !== null ? `${analysis.overallAvg.toFixed(1)}★` : "—";
    document.getElementById("heroTotalReviews").textContent = String(analysis.totalReviews);
    document.getElementById("heroNeedsWork").textContent = String(count);
  }

  /* =========================== RENDER: RATE FOOD (DINER) =========================== */

  function renderCategories() {
    const strip = document.getElementById("categories");
    strip.innerHTML = CATEGORIES.map(cat => `
      <button type="button" class="cat-chip ${selectedCategory === cat ? "active" : ""}" data-cat="${escapeHtml(cat)}">
        ${escapeHtml(cat)}
      </button>
    `).join("");
  }

  function getPublicDishRating(food, ownerMode, statMap) {
    if (ownerMode && statMap) {
      const stat = statMap.get(food.id);
      if (stat && stat.count > 0) {
        return { avg: stat.avg, count: stat.count };
      }
    }
    const count = Number.isInteger(food.ratingCount) && food.ratingCount > 0 ? food.ratingCount : 0;
    const sum = Number.isInteger(food.ratingSum) && food.ratingSum > 0 ? food.ratingSum : 0;
    if (count > 0 && sum >= count) {
      return { avg: Math.min(5, sum / count), count };
    }
    return { avg: null, count: 0 };
  }

  function renderMenu() {
    const rest = getActiveRestaurant();
    const ownerMode = isCurrentUserOwner();
    const analysis = ownerMode ? analyzeRestaurant(rest) : null;
    const statMap = ownerMode ? new Map(analysis.dishStats.map(d => [d.food.id, d])) : new Map();

    const hasBillFilter = billRateDishIds.size > 0;
    const billFocusActive = hasBillFilter && !showFullMenuOverride;
    const banner = document.getElementById("billRateBanner");
    const catalogControls = document.getElementById("catalogControls");
    const sectionLabel = document.getElementById("menuSectionLabel");
    const sectionHint = document.getElementById("menuSectionHint");

    if (banner) {
      banner.hidden = !hasBillFilter;
      banner.classList.toggle("is-full-menu", hasBillFilter && showFullMenuOverride);
      if (hasBillFilter) {
        const titleEl = document.getElementById("billRateBannerTitle");
        const subEl = document.getElementById("billRateBannerSub");
        const toggleBtn = document.getElementById("toggleFullMenuBtn");
        if (billFocusActive) {
          const titleParts = [];
          if (billRateRef) titleParts.push(`Bill #${billRateRef}`);
          if (qrTableParam) titleParts.push(`Table ${qrTableParam}`);
          titleEl.textContent = titleParts.length ? titleParts.join(" · ") : "Your Bill Dishes";
          subEl.textContent = "Showing only the dishes from your bill — tap any dish to rate.";
          toggleBtn.textContent = "Show Full Menu";
        } else {
          titleEl.textContent = billRateRef ? `Full Menu · Bill #${billRateRef}` : "Viewing Full Menu";
          subEl.textContent = "Switch back anytime to see only the dishes from your bill.";
          toggleBtn.textContent = "Back to Bill Dishes";
        }
      }
    }
    if (catalogControls) catalogControls.hidden = Boolean(rest.isEmpty) || billFocusActive;
    if (sectionLabel) sectionLabel.textContent = billFocusActive ? "Dishes From Your Bill" : "Menu Dishes";
    if (sectionHint) {
      sectionHint.textContent = billFocusActive
        ? "Tap a dish below to rate · Reviews are owner-only"
        : "Ratings from previous customers · Written reviews are owner-only";
    }

    const query = document.getElementById("searchInput").value.trim().toLowerCase();
    const sortBy = document.getElementById("sortSelect").value;

    let items;
    if (billFocusActive) {
      items = rest.foods.filter(food => billRateDishIds.has(food.id));
    } else {
      items = rest.foods.filter(food => {
        const matchCat = selectedCategory === "All" || food.category === selectedCategory;
        const matchDiet = selectedDiet === "all" || food.diet === selectedDiet;
        const matchQuery = !query ||
          food.name.toLowerCase().includes(query) ||
          (food.description || "").toLowerCase().includes(query) ||
          food.category.toLowerCase().includes(query);
        return matchCat && matchDiet && matchQuery;
      });
    }

    if (!billFocusActive) {
      if (sortBy === "highest") {
        items = [...items].sort((a, b) => {
          const ra = getPublicDishRating(a, ownerMode, statMap);
          const rb = getPublicDishRating(b, ownerMode, statMap);
          if ((rb.avg ?? -1) !== (ra.avg ?? -1)) return (rb.avg ?? -1) - (ra.avg ?? -1);
          return rb.count - ra.count;
        });
      } else if (ownerMode && sortBy === "lowest") {
        items = [...items].sort((a, b) => (statMap.get(b.id)?.urgencyScore ?? -1) - (statMap.get(a.id)?.urgencyScore ?? -1));
      } else if (sortBy === "price-asc") {
        items = [...items].sort((a, b) => a.price - b.price);
      } else if (sortBy === "price-desc") {
        items = [...items].sort((a, b) => b.price - a.price);
      }
    }

    document.getElementById("menuResultCount").textContent = `(${items.length})`;
    const grid = document.getElementById("menuGrid");
    grid.classList.toggle("is-bill-focus", billFocusActive);

    const featuredSlot = document.getElementById("featuredDishSlot");
    if (featuredSlot) {
      if (billFocusActive || !items.length || rest.isEmpty) {
        featuredSlot.hidden = true;
        featuredSlot.innerHTML = "";
      } else {
        const candidates = [...items].sort((a, b) => {
          const ra = getPublicDishRating(a, ownerMode, statMap);
          const rb = getPublicDishRating(b, ownerMode, statMap);
          const aHas = ra.count > 0 && ra.avg !== null ? 1 : 0;
          const bHas = rb.count > 0 && rb.avg !== null ? 1 : 0;
          if (bHas !== aHas) return bHas - aHas;
          if ((rb.avg ?? -1) !== (ra.avg ?? -1)) return (rb.avg ?? -1) - (ra.avg ?? -1);
          if (rb.count !== ra.count) return rb.count - ra.count;
          const aImg = safeImageUrl(a.image) ? 1 : 0;
          const bImg = safeImageUrl(b.image) ? 1 : 0;
          return bImg - aImg;
        });
        const feat = candidates[0];
        const fPub = getPublicDishRating(feat, ownerMode, statMap);
        const fHasRatings = fPub.count > 0 && fPub.avg !== null;
        const fAvgLabel = fHasRatings ? fPub.avg.toFixed(1) : "New";
        const fOverlayWarn = fHasRatings && fPub.avg < 3.4 ? "status-warn" : "";
        const fEyebrow = fHasRatings ? "★ Top Rated Dish" : "★ Featured Dish";
        const fDesc = feat.description || "Signature kitchen dish ready to order directly from your table.";
        featuredSlot.hidden = false;
        featuredSlot.innerHTML = `
          <article class="featured-dish-card" data-featured-dish="${escapeHtml(feat.id)}">
            <div class="featured-dish-media">
              ${dishMediaHtml(feat, "", "food-fallback-art")}
            </div>
            <div class="featured-dish-scrim" aria-hidden="true"></div>
            <div class="featured-dish-content">
              <div class="featured-dish-top">
                <span class="featured-eyebrow">${escapeHtml(fEyebrow)}</span>
                <span class="rating-overlay ${fOverlayWarn}" aria-label="${fHasRatings ? `Rated ${fAvgLabel} out of 5 from ${fPub.count} customer ratings` : "No ratings yet"}">
                  <span class="star-icon" aria-hidden="true">★</span>
                  <span>${escapeHtml(fAvgLabel)}</span>
                  ${fHasRatings ? `<span class="rating-overlay-count">(${fPub.count})</span>` : ""}
                </span>
              </div>
              <div class="featured-dish-bottom">
                <div class="featured-dish-copy">
                  <div class="featured-dish-meta">
                    <span class="diet-badge ${feat.diet === "non-veg" ? "non-veg" : ""}" title="${feat.diet === "non-veg" ? "Non-Vegetarian" : "Vegetarian"}"></span>
                    <span>${escapeHtml(feat.category)} · ${feat.diet === "non-veg" ? "Non-Veg" : "Veg"}</span>
                  </div>
                  <h3 class="featured-dish-title">${escapeHtml(feat.name)}</h3>
                  <p class="featured-dish-desc">${escapeHtml(fDesc)}</p>
                </div>
                <div class="featured-dish-action">
                  <span class="featured-dish-price">₹${Number(feat.price) || 0}</span>
                  <div class="card-order-row featured-order-row" data-order-row="${escapeHtml(feat.id)}">
                    ${renderCardOrderRowInner(feat.id, feat.name)}
                  </div>
                </div>
              </div>
            </div>
          </article>`;
      }
    }

    if (!items.length) {
      if (billFocusActive && !rest.foods.length) {
        grid.innerHTML = [0, 1, 2].map(() => `
          <div class="skeleton-card" aria-hidden="true">
            <div class="skeleton-media skeleton-shimmer"></div>
            <div class="skeleton-body">
              <div class="skeleton-line is-title skeleton-shimmer"></div>
              <div class="skeleton-line is-sub skeleton-shimmer"></div>
              <div class="skeleton-line is-wide skeleton-shimmer"></div>
              <div class="skeleton-line is-btn skeleton-shimmer"></div>
            </div>
          </div>`).join("");
        return;
      }
      if (billFocusActive) {
        grid.innerHTML = `
          <div class="empty-state">
            <strong>Couldn't match dishes from this bill</strong>
            Some items may have been removed or unlisted from the live menu.
            <div style="margin-top:12px;">
              <button type="button" class="btn btn-sm btn-secondary" data-show-full-menu="1">Show Full Menu</button>
            </div>
          </div>`;
        return;
      }
      grid.innerHTML = `
        <div class="empty-state">
          <strong>No matching dishes found</strong>
          Try clearing filters or use "Rate an unlisted dish" to add what you ate.
        </div>`;
      return;
    }

    grid.innerHTML = items.map((food, idx) => {
      const pubRating = getPublicDishRating(food, ownerMode, statMap);
      const hasRatings = pubRating.count > 0 && pubRating.avg !== null;
      const avgLabel = hasRatings ? pubRating.avg.toFixed(1) : "New";
      const overlayWarn = hasRatings && pubRating.avg < 3.4 ? "status-warn" : "";
      const overlayHtml = `
            <span class="rating-overlay ${overlayWarn}" aria-label="${hasRatings ? `Rated ${avgLabel} out of 5 from ${pubRating.count} customer ratings` : "No ratings yet"}">
              <span class="star-icon" aria-hidden="true">★</span>
              <span>${escapeHtml(avgLabel)}</span>
              ${hasRatings ? `<span class="rating-overlay-count">(${pubRating.count})</span>` : ""}
            </span>`;

      let signalHtml = "";
      let subtitleSuffix = "";
      let prefillStars = 0;
      let ctaLabel = sessionSubmittedDishes.has(food.id) ? "Rate again" : "Rate dish";

      if (ownerMode) {
        const stat = statMap.get(food.id);
        const hasReviews = stat && stat.count > 0;
        let signalClass = "";
        let signalText = "No customer ratings yet";
        let signalCount = "";
        if (hasReviews) {
          signalCount = `${stat.count} review${stat.count > 1 ? "s" : ""}`;
          if (stat.needsAttention && stat.topIssues.length) {
            signalClass = "is-warn";
            signalText = `Focus: ${stat.topIssues[0][0]}`;
          } else if (stat.topPraises.length) {
            signalClass = "is-good";
            signalText = `Loved for: ${stat.topPraises[0][0]}`;
          } else {
            signalText = `Avg ${stat.avg.toFixed(1)} out of 5`;
          }
        }
        signalHtml = `
            <div class="food-signal ${signalClass}">
              <span>${escapeHtml(signalText)}</span>
              ${signalCount ? `<span class="food-signal-count">${escapeHtml(signalCount)}</span>` : ""}
            </div>`;
      } else {
        signalHtml = hasRatings
          ? `
            <div class="food-rating-summary">
              <span class="food-rating-score"><span class="star-icon" aria-hidden="true">★</span>${escapeHtml(avgLabel)} <span style="font-weight:500;color:var(--text-muted)">/ 5</span></span>
              <span class="food-rating-count">${pubRating.count} customer rating${pubRating.count > 1 ? "s" : ""}</span>
            </div>`
          : `
            <div class="food-rating-summary is-unrated">
              <span>No ratings yet</span>
              <span class="food-rating-count">Be the first to rate</span>
            </div>`;
        if (sessionSubmittedDishes.has(food.id)) {
          subtitleSuffix = " · Sent privately ✓";
        }
      }

      const staggerIdx = Math.min(idx, 10);
      return `
        <article class="food-card" data-dish-id="${escapeHtml(food.id)}" style="--card-idx:${staggerIdx}">
          <div class="food-media">
            ${dishMediaHtml(food, "", "food-fallback-art")}
            <span class="diet-badge ${food.diet === "non-veg" ? "non-veg" : ""}" title="${food.diet === "non-veg" ? "Non-Vegetarian" : "Vegetarian"}"></span>
            ${overlayHtml}
          </div>
          <div class="food-body">
            <div class="food-top-row">
              <div>
                <h3>${escapeHtml(food.name)}</h3>
                <p class="food-cat-label">${escapeHtml(food.category)}${escapeHtml(subtitleSuffix)}</p>
              </div>
              <span class="food-price">₹${Number(food.price) || 0}</span>
            </div>
            <p class="food-desc">${escapeHtml(food.description || "Share how this dish tasted so the kitchen can keep improving.")}</p>
            ${signalHtml}
            <div class="dish-nut-row">
              ${buildDishNutritionChipHtml(food)}
            </div>
            ${billFocusActive ? `
            <div class="card-rate-row">
              <div class="inline-stars" aria-label="Quick star rating for ${escapeHtml(food.name)}">
                ${[1, 2, 3, 4, 5].map(n => `
                  <button type="button" class="inline-star-btn ${n <= prefillStars ? "filled" : ""}" data-quick-rate="${escapeHtml(food.id)}" data-stars="${n}" aria-label="Rate ${escapeHtml(food.name)} ${n} out of 5">★</button>
                `).join("")}
              </div>
              <button type="button" class="rate-cta" data-open-rate="${escapeHtml(food.id)}">${escapeHtml(ctaLabel)}</button>
            </div>` : ""}
            <div class="dish-fav-strip">
              <button type="button" class="dish-fav-chip ${isDishSavedInList(food.id, "wishlist") ? "is-saved" : ""}" data-toggle-fav-dish="${escapeHtml(food.id)}" data-fav-list="wishlist" aria-pressed="${isDishSavedInList(food.id, "wishlist") ? "true" : "false"}">${isDishSavedInList(food.id, "wishlist") ? "♥ Wishlisted" : "♡ Wishlist"}</button>
              <button type="button" class="dish-fav-chip ${isDishSavedInList(food.id, "must-try") ? "is-saved" : ""}" data-toggle-fav-dish="${escapeHtml(food.id)}" data-fav-list="must-try" aria-pressed="${isDishSavedInList(food.id, "must-try") ? "true" : "false"}">${isDishSavedInList(food.id, "must-try") ? "★ Must Try" : "☆ Must Try"}</button>
            </div>
            <div class="card-order-row" data-order-row="${escapeHtml(food.id)}">
              ${renderCardOrderRowInner(food.id, food.name)}
            </div>
          </div>
        </article>`;
    }).join("");
    renderCartBar();
    updateSaveActiveRestButton();
    renderPublicGallerySection();
  }

  /* =========================== RATING MODAL =========================== */

  function openRatingModal(dishId, initialStars = 0, existingReview = null) {
    const rest = getActiveRestaurant();
    const food = rest.foods.find(f => f.id === dishId) || allPublicDishesList.find(f => f.id === dishId);
    if (!food) return;

    const matchedExisting = existingReview
      || (currentUser ? mySubmittedReviews.find(r => r.dishId === dishId && r.authorId === currentUser.uid) : null);

    modalDishId = dishId;
    editingExistingReviewId = matchedExisting ? matchedExisting.id : null;
    draftStars = initialStars || (matchedExisting ? Number(matchedExisting.stars) || 0 : 0);
    draftAspects = matchedExisting && matchedExisting.aspects ? { ...matchedExisting.aspects } : {};
    draftTags = new Set(matchedExisting && Array.isArray(matchedExisting.tags) ? matchedExisting.tags : []);
    draftReviewPhotos = matchedExisting && Array.isArray(matchedExisting.photos) ? [...matchedExisting.photos].slice(0, 3) : [];

    document.getElementById("ratingModalTitle").textContent = food.name;
    document.getElementById("ratingModalCategory").textContent = `${food.category} · ${food.diet === "non-veg" ? "Non-Veg" : "Veg"}`;
    document.getElementById("ratingModalPrice").textContent = food.price ? `₹${food.price}` : "Price unlisted";
    renderRatingNutritionStrip(food);

    const editBanner = document.getElementById("ratingEditBanner");
    if (editBanner) editBanner.hidden = !matchedExisting;
    const submitBtn = document.getElementById("submitRatingBtn");
    if (submitBtn) submitBtn.textContent = matchedExisting ? "Update Review" : "Submit Feedback";

    const verifiedWrap = document.getElementById("ratingVerifiedOrderWrap");
    const verifiedSel = document.getElementById("ratingVerifiedOrderSelect");
    if (verifiedWrap && verifiedSel) {
      const eligibleOrders = !matchedExisting
        ? customerOrders.filter(o =>
            o.restaurantId === (food.restaurantId || rest.id)
            && o.status !== "cancelled"
            && (["preparing", "ready", "served"].includes(o.status) || o.paymentStatus === "paid")
          )
        : [];
      if (eligibleOrders.length) {
        verifiedWrap.hidden = false;
        verifiedSel.innerHTML = `<option value="">No order linked</option>` + eligibleOrders.map(o => {
          const tag = o.paymentStatus === "paid" ? "Paid" : o.status;
          return `<option value="${escapeHtml(o.id)}">Table ${escapeHtml(o.table || "?")} · ₹${Number(o.total) || 0} (${escapeHtml(tag)})</option>`;
        }).join("");
      } else {
        verifiedWrap.hidden = true;
        verifiedSel.innerHTML = "";
      }
    }

    const imgEl = document.getElementById("ratingModalImg");
    const src = safeImageUrl(food.image);
    const heroHeader = imgEl.closest(".rating-hero-header");
    if (src) {
      imgEl.src = src;
      imgEl.alt = food.name;
      imgEl.style.display = "block";
      if (heroHeader) heroHeader.classList.remove("has-no-img");
    } else {
      imgEl.style.display = "none";
      if (heroHeader) heroHeader.classList.add("has-no-img");
    }

    document.getElementById("reviewComment").value = matchedExisting ? (matchedExisting.comment || "") : "";
    document.getElementById("reviewerName").value = matchedExisting ? (matchedExisting.reviewerName || "") : (state.reviewerPrefs?.name || "");
    document.getElementById("reviewerTable").value = matchedExisting ? (matchedExisting.table || "") : (state.reviewerPrefs?.table || "");

    renderReviewPhotosPreview();
    renderModalControls();
    const modal = document.getElementById("ratingModal");
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    syncBodyModalLock();
    pushModalHistory("ratingModal");
  }

  function closeRatingModal(opts) {
    const modal = document.getElementById("ratingModal");
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    modalDishId = null;
    editingExistingReviewId = null;
    draftReviewPhotos = [];
    syncBodyModalLock();
    popModalHistoryIfTop("ratingModal", opts);
  }

  function renderModalControls() {
    const starPicker = document.getElementById("overallStarPicker");
    starPicker.innerHTML = [1, 2, 3, 4, 5].map(n => `
      <button type="button" class="big-star-btn ${n <= draftStars ? "active" : ""}" data-modal-star="${n}" aria-label="${n} star${n > 1 ? "s" : ""}">★</button>
    `).join("");

    document.getElementById("overallStarCaption").textContent =
      draftStars ? `${draftStars}/5 — ${STAR_LABELS[draftStars]}` : "Tap a star to rate this dish";

    const commentInput = document.getElementById("reviewComment");
    if (draftStars && draftStars <= 3) {
      commentInput.placeholder = "What felt off? (e.g. seasoning, temperature, portion size, cook level)";
    } else {
      commentInput.placeholder = "e.g. Great aroma, just reduce the oil or keep it slightly warmer.";
    }

    const aspectContainer = document.getElementById("aspectPickers");
    aspectContainer.innerHTML = ASPECTS.map(a => {
      const selected = draftAspects[a.key] || 0;
      return `
        <div class="aspect-row">
          <span class="aspect-row-label">${escapeHtml(a.label)}</span>
          <div class="aspect-num-group">
            ${[1, 2, 3, 4, 5].map(n => {
              let cls = "";
              if (selected === n) cls = n <= 2 ? "active-low" : n === 3 ? "active-mid" : "active-high";
              return `<button type="button" class="aspect-num-btn ${cls}" data-aspect="${a.key}" data-val="${n}" aria-label="${escapeHtml(a.label)} ${n} out of 5">${n}</button>`;
            }).join("")}
          </div>
        </div>`;
    }).join("");

    document.getElementById("issueTagPicker").innerHTML = ISSUE_TAGS.map(tag => `
      <button type="button" class="tag-chip issue ${draftTags.has(tag) ? "selected" : ""}" data-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>
    `).join("");

    document.getElementById("praiseTagPicker").innerHTML = PRAISE_TAGS.map(tag => `
      <button type="button" class="tag-chip praise ${draftTags.has(tag) ? "selected" : ""}" data-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>
    `).join("");
  }

  async function handleRatingSubmit(event) {
    event.preventDefault();
    if (!modalDishId) return;
    if (!draftStars) {
      showToast("Please select an overall star rating first.", "error");
      return;
    }

    const rest = getActiveRestaurant();
    const dish = rest.foods.find(f => f.id === modalDishId) || allPublicDishesList.find(f => f.id === modalDishId);
    const reviewerName = document.getElementById("reviewerName").value.trim();
    const reviewerTable = document.getElementById("reviewerTable").value.trim();
    const comment = document.getElementById("reviewComment").value.trim();
    const verifiedOrderId = document.getElementById("ratingVerifiedOrderSelect")?.value || "";

    state.reviewerPrefs = { name: reviewerName, table: reviewerTable };
    const cleanAspects = {};
    Object.entries(draftAspects).forEach(([k, v]) => {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 1 && n <= 5) cleanAspects[k] = n;
    });

    const targetRestId = dish?.restaurantId || rest.id;
    const cloudRestSnapshot = cloudRestaurants[targetRestId] || publicRestaurantsList.find(r => r.id === targetRestId) || null;
    const isCloudRestaurant = Boolean(cloudRestSnapshot || activeCloudSynced);

    // Require Google Sign-In on cloud-published restaurants: prompt immediately on first save
    let actingUser = currentUser;
    if (!actingUser && isCloudRestaurant) {
      try {
        const signedUser = await signInWithGoogle();
        if (!signedUser) return;
        actingUser = signedUser;
        currentUser = signedUser;
      } catch (err) {
        const code = err?.code || "";
        if (isEmbeddedFrame() || code === "auth/popup-blocked" || code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" || code === "auth/unauthorized-domain") {
          authFallbackNeeded = true;
          renderCloudStrip();
        }
        showToast("Please sign in with Google to send your rating to the owner.", "error");
        return;
      }
    }

    const rawAlias = reviewerName || (actingUser?.displayName && !actingUser.displayName.includes("@") ? actingUser.displayName : "Anonymous");
    const safeAlias = rawAlias.includes("@") ? "Anonymous" : rawAlias;
    const ownerMode = Boolean(actingUser && (cloudRestaurants[targetRestId]?.ownerId === actingUser.uid || cloudRestSnapshot?.ownerId === actingUser.uid));

    if (actingUser && isCloudRestaurant) {
      try {
        const result = await saveReview(targetRestId, modalDishId, draftStars, comment, {
          aspects: cleanAspects,
          tags: Array.from(draftTags),
          reviewerName: safeAlias,
          table: reviewerTable,
          photos: draftReviewPhotos,
          verifiedOrderId: editingExistingReviewId ? "" : verifiedOrderId,
          existingReviewId: editingExistingReviewId || null
        });
        sessionSubmittedDishes.add(modalDishId);
        saveState();
        closeRatingModal();
        renderHeaderAndBadges();
        renderMenu();
        if (activeView === "customer-auth") renderMyReviewsSection();
        const editedFlag = Boolean(result && result._edited);
        if (ownerMode) {
          showToast(
            `${editedFlag ? "Updated" : "Synced"} ${draftStars}★ feedback for ${dish?.name || "this dish"}!`,
            "success",
            "View Insights",
            () => switchView("insights")
          );
        } else {
          const upi = getActiveUpiDetails();
          if (upi.upiId && !editedFlag) {
            showToast(
              `Thank you! Your ${draftStars}★ rating updates ${dish?.name || "this dish"}'s average. Ready to pay?`,
              "success",
              "Pay via UPI",
              () => openPayModal()
            );
          } else {
            showToast(
              `${editedFlag ? "Review updated!" : "Thank you!"} Your ${draftStars}★ rating updates ${dish?.name || "this dish"}'s average.${result?.verifiedOrder ? " Verified Order badge applied." : ""}`,
              "success"
            );
          }
        }
        return;
      } catch (err) {
        console.error(err);
        showToast(err?.message || "Could not send feedback right now. Please check your connection and try again.", "error");
        return;
      }
    }

    sessionSubmittedDishes.add(modalDishId);
    if (ownerMode) {
      const review = {
        id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        dishId: modalDishId,
        stars: draftStars,
        aspects: cleanAspects,
        tags: Array.from(draftTags),
        comment,
        reviewerName: safeAlias,
        table: reviewerTable,
        createdAt: Date.now(),
        isSample: false
      };
      rest.reviews.unshift(review);
      saveState();
    } else if (!isCloudRestaurant) {
      // Unauthenticated local preview: keep in owner's local storage and update numeric dish aggregate.
      const review = {
        id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        dishId: modalDishId,
        stars: draftStars,
        aspects: cleanAspects,
        tags: Array.from(draftTags),
        comment,
        reviewerName: safeAlias,
        table: reviewerTable,
        createdAt: Date.now(),
        isSample: false
      };
      rest.reviews.unshift(review);
      const localDish = rest.foods.find(f => f.id === modalDishId);
      if (localDish) {
        localDish.ratingCount = (Number.isInteger(localDish.ratingCount) ? localDish.ratingCount : 0) + 1;
        localDish.ratingSum = (Number.isInteger(localDish.ratingSum) ? localDish.ratingSum : 0) + draftStars;
      }
      saveState();
    }

    closeRatingModal();
    renderHeaderAndBadges();
    renderMenu();
    if (ownerMode && activeView === "insights") renderInsights();

    if (ownerMode) {
      showToast(
        `Thanks! ${draftStars}★ feedback saved for ${dish?.name || "this dish"}.`,
        "success",
        "View Insights",
        () => switchView("insights")
      );
    } else {
      const upi = getActiveUpiDetails();
      if (upi.upiId) {
        showToast(
          `Thank you! Your ${draftStars}★ rating updates the dish average. Ready to pay your bill?`,
          "success",
          "Pay via UPI",
          () => openPayModal()
        );
      } else {
        showToast(
          `Thank you! Your ${draftStars}★ rating updates the dish average. Written feedback is private to the owner.`,
          "success"
        );
      }
    }
  }

  /* =========================== UNLISTED DISH MODAL =========================== */

  function openCustomDishModal() {
    document.getElementById("customDishForm").reset();
    const modal = document.getElementById("customDishModal");
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    syncBodyModalLock();
    pushModalHistory("customDishModal");
    document.getElementById("customDishName").focus();
  }

  function closeCustomDishModal(opts) {
    const modal = document.getElementById("customDishModal");
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    syncBodyModalLock();
    popModalHistoryIfTop("customDishModal", opts);
  }

  async function handleCustomDishSubmit(event) {
    event.preventDefault();
    const name = document.getElementById("customDishName").value.trim();
    if (!name) return;

    const category = document.getElementById("customDishCategory").value;
    const price = Math.max(0, Number(document.getElementById("customDishPrice").value) || 0);
    const diet = document.querySelector('input[name="customDiet"]:checked')?.value || "veg";

    const rest = getActiveRestaurant();
    const cloudRestSnapshot = cloudRestaurants[rest.id] || null;
    const isCloudRestaurant = Boolean(cloudRestSnapshot || activeCloudSynced);

    if (isCloudRestaurant && cloudRestSnapshot) {
      let actingUser = currentUser;
      if (!actingUser) {
        try {
          const signedUser = await signInWithGoogle();
          if (!signedUser) return;
          actingUser = signedUser;
          currentUser = signedUser;
        } catch (err) {
          const code = err?.code || "";
          if (isEmbeddedFrame() || code === "auth/popup-blocked" || code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" || code === "auth/unauthorized-domain") {
            authFallbackNeeded = true;
            renderCloudStrip();
          }
          showToast("Please sign in with Google to rate an unlisted dish.", "error");
          return;
        }
      }
      try {
        const created = await createDish(cloudRestSnapshot, {
          name,
          category,
          price,
          diet,
          description: "Added by diner during feedback.",
          image: ""
        });
        if (!rest.foods.some(f => f.id === created.id)) {
          rest.foods.unshift(created);
        }
        closeCustomDishModal();
        renderMenu();
        openRatingModal(created.id, 0);
        return;
      } catch (err) {
        console.error(err);
        showToast("Could not add unlisted dish to cloud. Please try again.", "error");
        return;
      }
    }

    const newDish = {
      id: `dish-${Date.now()}`,
      name,
      category,
      price,
      diet,
      description: "Added by diner during feedback.",
      image: ""
    };

    rest.foods.unshift(newDish);
    saveState();
    closeCustomDishModal();
    renderMenu();
    openRatingModal(newDish.id, 0);
  }

  /* =========================== RENDER: OWNER INSIGHTS =========================== */

  function renderInsights() {
    const rest = getActiveRestaurant();
    const analysis = analyzeRestaurant(rest);

    // Sample banner
    const hasSample = rest.reviews.some(r => r.isSample);
    document.getElementById("sampleDataBanner").hidden = !hasSample;

    // KPIs (animated count-up on real data)
    animateNumberEl(
      document.getElementById("kpiOverall"),
      analysis.overallAvg !== null ? analysis.overallAvg : NaN,
      { decimals: 1 }
    );
    document.getElementById("kpiOverallStatus").textContent =
      analysis.overallAvg === null
        ? "No reviews yet"
        : analysis.overallAvg >= 4.2
          ? "Strong customer satisfaction"
          : analysis.overallAvg >= 3.5
            ? "Good, targeted improvements ready"
            : "Needs immediate kitchen focus";

    animateNumberEl(document.getElementById("kpiTotalReviews"), analysis.totalReviews, { decimals: 0 });
    document.getElementById("kpiDishesCovered").textContent =
      `${analysis.dishesRated} of ${rest.foods.length} dishes rated`;
    animateNumberEl(document.getElementById("kpiNeedsAttention"), analysis.dishesNeedingFocus, { decimals: 0 });

    if (analysis.weakestOverallAspect) {
      document.getElementById("kpiWeakestAspect").textContent = analysis.weakestOverallAspect.label;
      document.getElementById("kpiWeakestScore").textContent =
        `${analysis.weakestOverallAspect.avg.toFixed(1)} / 5.0 average across ${analysis.weakestOverallAspect.count} ratings`;
    } else {
      document.getElementById("kpiWeakestAspect").textContent = "—";
      document.getElementById("kpiWeakestScore").textContent = "Rate dish aspects to pinpoint";
    }

    // Aspect bars
    const aspectContainer = document.getElementById("aspectBars");
    aspectContainer.innerHTML = analysis.overallAspectScores.map(a => {
      if (a.avg === null) {
        return `
          <div class="bar-row">
            <div class="bar-label-line">
              <span class="bar-label-name">${escapeHtml(a.label)}</span>
              <span class="bar-label-val" style="color:var(--text-muted)">No data</span>
            </div>
            <div class="bar-track"><div class="bar-fill" style="width:0%"></div></div>
          </div>`;
      }
      const tone = scoreTone(a.avg);
      const pct = Math.max(4, Math.round((a.avg / 5) * 100));
      return `
        <div class="bar-row">
          <div class="bar-label-line">
            <span class="bar-label-name">${escapeHtml(a.label)}</span>
            <span class="bar-label-val ${tone}">${a.avg.toFixed(1)} / 5</span>
          </div>
          <div class="bar-track"><div class="bar-fill ${tone}" style="width:${pct}%"></div></div>
        </div>`;
    }).join("");

    const takeaway = document.getElementById("aspectTakeaway");
    if (analysis.weakestOverallAspect) {
      const w = analysis.weakestOverallAspect;
      takeaway.innerHTML = `<strong>Top kitchen opportunity:</strong> ${escapeHtml(w.label)} (${w.avg.toFixed(1)}/5). ${escapeHtml(w.advice)}`;
    } else {
      takeaway.textContent = "As diners submit optional aspect scores, your weakest kitchen area will appear here.";
    }

    // Tag breakdown bars
    renderTagBarList("topIssueTags", analysis.topIssues, "warn", "No issue tags reported yet.");
    renderTagBarList("topPraiseTags", analysis.topPraises, "good", "No praise tags yet.");

    // Priority action plan
    renderPriorityList(analysis);

    // Performance table
    renderPerfTable(analysis);

    // Feedback feed
    populateFeedDishFilter(rest);
    renderFeedbackFeed(rest);
  }

  function renderTagBarList(elId, entries, tone, emptyMsg) {
    const el = document.getElementById(elId);
    if (!entries.length) {
      el.innerHTML = `<p style="font-size:13px;color:var(--text-muted)">${escapeHtml(emptyMsg)}</p>`;
      return;
    }
    const maxVal = entries[0][1];
    el.innerHTML = entries.slice(0, 5).map(([tag, count]) => {
      const pct = Math.max(12, Math.round((count / maxVal) * 100));
      return `
        <button type="button" class="bar-row-btn" data-filter-tag="${escapeHtml(tag)}">
          <div class="bar-label-line">
            <span class="bar-label-name">${escapeHtml(tag)}</span>
            <span class="bar-label-val ${tone}">${count}×</span>
          </div>
          <div class="bar-track"><div class="bar-fill ${tone}" style="width:${pct}%"></div></div>
        </button>`;
    }).join("");
  }

  function renderPriorityList(analysis) {
    const container = document.getElementById("priorityList");
    let items = [...analysis.dishStats].sort((a, b) => b.urgencyScore - a.urgencyScore);

    if (actionFilter === "open") {
      items = items.filter(d => d.needsAttention && d.ownerStatus !== "resolved");
    } else if (actionFilter === "resolved") {
      items = items.filter(d => d.ownerStatus === "resolved");
    }

    if (!items.length) {
      const emptyText = actionFilter === "open"
        ? "No urgent improvement items right now! All rated dishes are performing well or marked resolved."
        : actionFilter === "resolved"
          ? "No dishes marked resolved yet."
          : "No dishes in menu yet.";
      container.innerHTML = `<div class="empty-state"><strong>All clear</strong>${escapeHtml(emptyText)}</div>`;
      return;
    }

    container.innerHTML = items.map(d => {
      let badgeCls = "none";
      let badgeLabel = "No data";
      if (d.ownerStatus === "resolved") {
        badgeCls = "resolved";
        badgeLabel = "Resolved";
      } else if (d.ownerStatus === "progress") {
        badgeCls = "progress";
        badgeLabel = "In Progress";
      } else if (d.isUrgent) {
        badgeCls = "urgent";
        badgeLabel = "Urgent Fix";
      } else if (d.needsAttention) {
        badgeCls = "watch";
        badgeLabel = "Watch";
      } else if (d.count > 0) {
        badgeCls = "strong";
        badgeLabel = "Strong";
      }

      const tagsHtml = [
        ...d.topIssues.slice(0, 3).map(([t, c]) => `<span class="micro-tag issue">${escapeHtml(t)} · ${c}</span>`),
        ...d.topPraises.slice(0, 2).map(([t, c]) => `<span class="micro-tag praise">${escapeHtml(t)} · ${c}</span>`)
      ].join("");

      const actionButtons = d.count > 0 ? `
        <div class="priority-actions">
          ${d.ownerStatus !== "progress" && d.ownerStatus !== "resolved"
            ? `<button type="button" class="btn btn-sm btn-secondary" data-set-status="${escapeHtml(d.food.id)}" data-status="progress">Mark In Progress</button>`
            : ""}
          ${d.ownerStatus !== "resolved"
            ? `<button type="button" class="btn btn-sm btn-primary" data-set-status="${escapeHtml(d.food.id)}" data-status="resolved">Mark Resolved</button>`
            : `<button type="button" class="btn btn-sm btn-secondary" data-set-status="${escapeHtml(d.food.id)}" data-status="open">Reopen</button>`}
          <button type="button" class="link-btn" data-jump-reviews="${escapeHtml(d.food.id)}">View ${d.count} review${d.count > 1 ? "s" : ""} →</button>
        </div>` : "";

      return `
        <article class="priority-item">
          ${dishMediaHtml(d.food, "priority-thumb", "priority-thumb-fallback")}
          <div>
            <div class="priority-head">
              <span class="priority-title">${escapeHtml(d.food.name)} <span style="font-family:var(--font-sans);font-size:13px;font-weight:500;color:var(--text-muted)">· ${d.avg !== null ? `${d.avg.toFixed(1)}★` : "Unrated"}</span></span>
              <span class="status-pill ${badgeCls}">${escapeHtml(badgeLabel)}</span>
            </div>
            <p class="priority-diagnosis">${escapeHtml(d.diagnosis)}</p>
            ${tagsHtml ? `<div class="priority-meta-row">${tagsHtml}</div>` : ""}
            ${actionButtons}
          </div>
        </article>`;
    }).join("");
  }

  function renderPerfTable(analysis) {
    const sortKey = document.getElementById("perfSortSelect").value;
    let rows = [...analysis.dishStats];

    if (sortKey === "worst") {
      rows.sort((a, b) => (a.avg ?? 99) - (b.avg ?? 99));
    } else if (sortKey === "best") {
      rows.sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));
    } else if (sortKey === "reviews") {
      rows.sort((a, b) => b.count - a.count);
    } else {
      rows.sort((a, b) => a.food.name.localeCompare(b.food.name));
    }

    const tbody = document.getElementById("perfTableBody");
    tbody.innerHTML = rows.map(d => {
      const topTag = d.topIssues[0]
        ? `<span class="micro-tag issue">${escapeHtml(d.topIssues[0][0])} (${d.topIssues[0][1]})</span>`
        : d.topPraises[0]
          ? `<span class="micro-tag praise">${escapeHtml(d.topPraises[0][0])} (${d.topPraises[0][1]})</span>`
          : "—";
      const statusCls = d.ownerStatus === "resolved"
        ? "resolved"
        : d.isUrgent
          ? "urgent"
          : d.needsAttention
            ? "watch"
            : d.count > 0
              ? "strong"
              : "none";
      const statusLabel = d.ownerStatus === "resolved"
        ? "Resolved"
        : d.isUrgent
          ? "Urgent"
          : d.needsAttention
            ? "Improve"
            : d.count > 0
              ? "Strong"
              : "Unrated";

      return `
        <tr>
          <td><strong>${escapeHtml(d.food.name)}</strong></td>
          <td>${escapeHtml(d.food.category)}</td>
          <td class="perf-rating-cell">${d.avg !== null ? `${d.avg.toFixed(1)}★` : "—"}</td>
          <td>${d.count}</td>
          <td>${d.weakestAspect ? `${escapeHtml(d.weakestAspect.label)} (${d.weakestAspect.score.toFixed(1)})` : "—"}</td>
          <td>${topTag}</td>
          <td><span class="status-pill ${statusCls}">${escapeHtml(statusLabel)}</span></td>
        </tr>`;
    }).join("");
  }

  function populateFeedDishFilter(rest) {
    const select = document.getElementById("feedDishFilter");
    const prev = select.value || "all";
    select.innerHTML = `<option value="all">All dishes</option>` +
      rest.foods.map(f => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.name)}</option>`).join("");
    if (prev === "all" || rest.foods.some(f => f.id === prev)) {
      select.value = prev;
    }
  }

  function renderFeedbackFeed(rest) {
    const dishFilter = document.getElementById("feedDishFilter").value;
    const sentiment = document.getElementById("feedSentimentFilter").value;
    const foodMap = new Map(rest.foods.map(f => [f.id, f]));

    const tagBar = document.getElementById("activeTagFilterBar");
    if (activeTagFilter) {
      tagBar.hidden = false;
      document.getElementById("activeTagFilterLabel").textContent = activeTagFilter;
    } else {
      tagBar.hidden = true;
    }

    const filtered = [...rest.reviews]
      .sort((a, b) => b.createdAt - a.createdAt)
      .filter(r => {
        if (dishFilter !== "all" && r.dishId !== dishFilter) return false;
        if (sentiment === "needs-work" && r.stars > 3) return false;
        if (sentiment === "praise" && r.stars < 4) return false;
        if (activeTagFilter && !(r.tags || []).includes(activeTagFilter)) return false;
        return true;
      });

    const feed = document.getElementById("feedbackFeed");
    if (!filtered.length) {
      feed.innerHTML = `<div class="empty-state"><strong>No matching reviews</strong>Adjust filters above or collect more diner ratings.</div>`;
      return;
    }

    feed.innerHTML = filtered.map(r => {
      const dishName = foodMap.get(r.dishId)?.name || "Removed dish";
      const badgeCls = r.stars <= 2 ? "low" : r.stars === 3 ? "mid" : "high";
      const tagsHtml = (r.tags || []).map(t => {
        const cls = ISSUE_TAGS.includes(t) ? "issue" : "praise";
        return `<span class="micro-tag ${cls}">${escapeHtml(t)}</span>`;
      }).join("");

      const aspectsHtml = r.aspects
        ? ASPECTS
            .filter(a => Number(r.aspects[a.key]) >= 1)
            .map(a => `<span>${escapeHtml(a.label)}: <strong>${Number(r.aspects[a.key])}/5</strong></span>`)
            .join("")
        : "";

      const photosHtml = Array.isArray(r.photos) && r.photos.length
        ? `<div class="review-photos-strip">${r.photos.map(p => {
            const src = safeImageUrl(p);
            return src ? `<img src="${escapeHtml(src)}" alt="Review photo for ${escapeHtml(dishName)}" loading="lazy">` : "";
          }).join("")}</div>`
        : "";

      const suspectReason = detectSuspiciousReview(r, rest.reviews);
      const badgesHtml = [
        r.verifiedOrder ? `<span class="verified-badge">✓ Verified Order</span>` : "",
        r.isPublicGallery ? `<span class="rating-pill-sm">Public Gallery</span>` : "",
        suspectReason ? `<span class="suspect-badge" title="${escapeHtml(suspectReason)}">⚠ Flag: ${escapeHtml(suspectReason)}</span>` : ""
      ].filter(Boolean).join(" ");

      const metaParts = [
        escapeHtml(r.reviewerName || "Anonymous"),
        r.table ? `Table ${escapeHtml(r.table)}` : "",
        formatRelativeTime(r.createdAt),
        r.isSample ? "Sample" : ""
      ].filter(Boolean).join(" · ");

      const ownerControlsHtml = !r.isSample ? `
        <div class="owner-reply-editor">
          <div style="display:flex;gap:8px;align-items:center;">
            <input type="text" class="owner-reply-input" data-reply-input="${escapeHtml(r.id)}" maxlength="500" value="${escapeHtml(r.ownerReply || "")}" placeholder="Write a reply to this diner...">
            <button type="button" class="btn btn-sm btn-secondary" data-save-reply="${escapeHtml(r.id)}">Reply</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--text-secondary);cursor:pointer;">
              <input type="checkbox" data-toggle-gallery="${escapeHtml(r.id)}" ${r.isPublicGallery ? "checked" : ""}>
              Show in public photo gallery
            </label>
            <div style="display:flex;gap:8px;align-items:center;">
              <button type="button" class="btn btn-sm btn-ghost" data-report-review="${escapeHtml(r.id)}" data-report-rest="${escapeHtml(rest.id)}">Report</button>
              <button type="button" class="btn-danger-ghost" data-delete-review="${escapeHtml(r.id)}">Remove</button>
            </div>
          </div>
        </div>` : `
        <div class="review-footer">
          <span style="font-size:12px;color:var(--text-muted)">Sample demo review</span>
          <button type="button" class="btn-danger-ghost" data-delete-review="${escapeHtml(r.id)}">Remove</button>
        </div>`;

      return `
        <article class="review-card">
          <div class="review-head">
            <div>
              <div class="review-dish-name">${escapeHtml(dishName)}</div>
              <div class="review-byline">${metaParts}</div>
              ${badgesHtml ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">${badgesHtml}</div>` : ""}
            </div>
            <span class="review-stars-badge ${badgeCls}">${r.stars}/5 ★</span>
          </div>
          ${r.comment ? `<p class="review-comment">“${escapeHtml(r.comment)}”</p>` : ""}
          ${photosHtml}
          ${tagsHtml ? `<div class="priority-meta-row" style="margin-bottom:6px">${tagsHtml}</div>` : ""}
          ${aspectsHtml ? `<div class="review-aspects">${aspectsHtml}</div>` : ""}
          ${r.ownerReply ? `<div class="owner-reply-box"><strong>Owner reply:</strong> ${escapeHtml(r.ownerReply)}</div>` : ""}
          ${ownerControlsHtml}
        </article>`;
    }).join("");
  }

  /* =========================== EXPORT REPORTS =========================== */

  function downloadBlob(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function exportCsv() {
    const rest = getActiveRestaurant();
    const foodMap = new Map(rest.foods.map(f => [f.id, f]));
    const headers = [
      "Restaurant", "Dish", "Category", "Overall Stars",
      "Taste", "Serving Temp", "Portion Size", "Value", "Presentation",
      "Tags", "Comment", "Reviewer", "Table", "Date", "Sample"
    ];

    const csvCell = val => `"${String(val ?? "").replace(/"/g, '""')}"`;
    const rows = rest.reviews.map(r => {
      const f = foodMap.get(r.dishId);
      return [
        rest.name,
        f?.name || "Removed dish",
        f?.category || "",
        r.stars,
        r.aspects?.taste ?? "",
        r.aspects?.temperature ?? "",
        r.aspects?.portion ?? "",
        r.aspects?.value ?? "",
        r.aspects?.presentation ?? "",
        (r.tags || []).join("; "),
        r.comment || "",
        r.reviewerName || "Anonymous",
        r.table || "",
        new Date(r.createdAt).toISOString(),
        r.isSample ? "Yes" : "No"
      ].map(csvCell).join(",");
    });

    downloadBlob([headers.map(csvCell).join(","), ...rows].join("\n"), `${rest.id}-feedback.csv`, "text/csv;charset=utf-8");
    showToast("CSV feedback report downloaded.", "success");
  }

  function exportJson() {
    const rest = getActiveRestaurant();
    downloadBlob(JSON.stringify(rest, null, 2), `${rest.id}-backup.json`, "application/json");
    showToast("JSON backup downloaded.", "success");
  }

  /* =========================== MENU MANAGER =========================== */

  function renderMenuManager() {
    const rest = getActiveRestaurant();
    document.getElementById("menuMgrCount").textContent = String(rest.foods.length);
    const list = document.getElementById("menuMgrList");

    if (!rest.foods.length) {
      list.innerHTML = `<div class="empty-state"><strong>Your menu is empty</strong>Add dishes using the form so diners can start rating.</div>`;
      return;
    }

    list.innerHTML = rest.foods.map(f => {
      const dishRevs = rest.reviews.filter(r => r.dishId === f.id);
      const revCount = dishRevs.length;
      const ratingText = revCount > 0
        ? `★ ${(dishRevs.reduce((s, r) => s + Number(r.stars || 0), 0) / revCount).toFixed(1)} · ${revCount} review${revCount === 1 ? "" : "s"}`
        : "Unrated · 0 reviews";
      const nut = restaurantNutrition[f.id];
      const nutLoading = nutritionInFlightIds.has(f.id);
      const nutFailed = nutritionFailedIds.has(f.id);
      const nutBadge = nutLoading
        ? `<span class="nut-status-badge">Analyzing…</span>`
        : nut
          ? `<span class="nut-status-badge ${nut.verificationStatus === "verified" ? "is-verified" : nut.verificationStatus === "owner-edited" ? "is-owner-edited" : ""}">${nut.verificationStatus === "verified" ? "✓ Verified" : nut.verificationStatus === "owner-edited" ? "Owner recipe" : "≈ Estimated"} · ${Number(nut.per100g?.calories || 0)} kcal/100g</span>`
          : nutFailed
            ? `<span class="nut-warning-pill">Nutrition failed</span>`
            : `<span class="nut-mini-tag">Nutrition missing</span>`;
      return `
        <div class="mgr-row">
          <div class="mgr-row-info">
            ${dishMediaHtml(f, "mgr-thumb", "mgr-thumb-fallback")}
            <div style="min-width:0">
              <div class="mgr-title">${escapeHtml(f.name)}</div>
              <div class="mgr-sub">${escapeHtml(f.category)} · ₹${f.price} · ${f.diet === "non-veg" ? "Non-Veg" : "Veg"} · ${escapeHtml(ratingText)}</div>
              <div class="menu-mgr-nut-row">${nutBadge}</div>
            </div>
          </div>
          <div class="mgr-actions">
            <button type="button" class="btn btn-sm btn-secondary" data-open-nutrition="${escapeHtml(f.id)}">Nutrition</button>
            <button type="button" class="btn btn-sm btn-ghost" data-edit-dish="${escapeHtml(f.id)}">Edit</button>
            <button type="button" class="btn-danger-ghost" data-delete-dish="${escapeHtml(f.id)}">Delete</button>
          </div>
        </div>`;
    }).join("");
  }

  function updateDishPhotoPreview(url, hintText = "Auto-compressed for fast mobile loading") {
    const wrap = document.getElementById("dishImagePreviewWrap");
    const img = document.getElementById("dishImagePreview");
    const hint = document.getElementById("dishPhotoHint");
    const clean = safeImageUrl(url);
    if (wrap && img) {
      if (clean) {
        img.src = clean;
        wrap.hidden = false;
      } else {
        img.removeAttribute("src");
        wrap.hidden = true;
      }
    }
    if (hint) hint.textContent = hintText;
  }

  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith("image/")) {
        reject(new Error("Please pick a valid image file (JPG, PNG, or WebP)."));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read selected photo."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Unsupported image format. Try JPG or PNG."));
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("Image processing unavailable on this browser."));
            return;
          }
          const tryEncode = (maxW, maxH, mime, quality) => {
            const scale = Math.min(1, maxW / img.width, maxH / img.height);
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            ctx.fillStyle = "#171410";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            return canvas.toDataURL(mime, quality);
          };

          const attempts = [
            [640, 480, "image/webp", 0.72],
            [640, 480, "image/jpeg", 0.72],
            [560, 420, "image/jpeg", 0.6],
            [480, 360, "image/jpeg", 0.5],
            [400, 300, "image/jpeg", 0.42]
          ];
          const maxLen = 220000;
          for (const [w, h, mime, q] of attempts) {
            const dataUrl = tryEncode(w, h, mime, q);
            if (
              dataUrl &&
              dataUrl.length <= maxLen &&
              /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)
            ) {
              resolve(dataUrl);
              return;
            }
          }
          reject(new Error("Photo is too large to optimize. Please choose a smaller image."));
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  function resetDishForm() {
    editingDishId = null;
    draftDishImageData = "";
    draftDishImageCleared = false;
    document.getElementById("dishForm").reset();
    document.getElementById("editDishId").value = "";
    const fileInput = document.getElementById("dishImageFileInput");
    if (fileInput) fileInput.value = "";
    const serveInput = document.getElementById("dishServingInput");
    if (serveInput) serveInput.value = "";
    const ingInput = document.getElementById("dishIngredientsInput");
    if (ingInput) ingInput.value = "";
    const detailsEl = document.getElementById("dishRecipeDetails");
    if (detailsEl) detailsEl.open = false;
    updateDishPhotoPreview("");
    document.getElementById("dishFormTitle").textContent = "Add New Dish";
    document.getElementById("dishSubmitBtn").textContent = "Add Dish to Menu";
    document.getElementById("cancelEditDishBtn").hidden = true;
  }

  async function handleDishFormSubmit(event) {
    event.preventDefault();
    const rest = getActiveRestaurant();
    const name = document.getElementById("dishNameInput").value.trim();
    const category = document.getElementById("dishCategoryInput").value;
    const price = Math.max(1, Number(document.getElementById("dishPriceInput").value) || 0);
    const diet = document.querySelector('input[name="dishDiet"]:checked')?.value || "veg";
    const description = document.getElementById("dishDescInput").value.trim();
    const rawImgUrl = document.getElementById("dishImageInput").value.trim();
    const safeUrl = rawImgUrl ? safeImageUrl(rawImgUrl) : "";
    const servingOverride = Number(document.getElementById("dishServingInput")?.value) || 0;
    const rawRecipeText = document.getElementById("dishIngredientsInput")?.value.trim() || "";
    const parsedIngredients = rawRecipeText ? parseOwnerRecipeText(rawRecipeText) : [];

    if (rawImgUrl && !safeUrl) {
      showToast("Please use a valid https:// image URL or upload a photo.", "error");
      return;
    }

    const chosenImage = draftDishImageData
      ? safeImageUrl(draftDishImageData)
      : (rawImgUrl ? safeUrl : "");

    if (!name) return;

    const cloudRest = cloudRestaurants[rest.id];
    const isCloudOwner = Boolean(currentUser && activeCloudSynced && cloudRest && cloudRest.ownerId === currentUser.uid);

    if (editingDishId) {
      const target = rest.foods.find(f => f.id === editingDishId);
      if (target) {
        const nextImage = draftDishImageData
          ? chosenImage
          : (rawImgUrl ? safeUrl : (draftDishImageCleared ? "" : (target.image || "")));
        const shouldReanalyze = parsedIngredients.length > 0
          || servingOverride > 0
          || !restaurantNutrition[target.id]
          || target.name !== name
          || target.description !== description
          || target.diet !== diet;
        if (isCloudOwner) {
          try {
            await updateDish(target, {
              name,
              category,
              price,
              diet,
              description,
              image: nextImage
            });
            showToast(`Updated "${name}" in cloud.`, "success");
            const updatedDish = { ...target, name, category, price, diet, description, image: nextImage };
            resetDishForm();
            if (shouldReanalyze) {
              runNutritionAnalysisForDish(updatedDish, cloudRest, {
                recipeOverride: parsedIngredients.length ? parsedIngredients : null,
                servingOverride,
                showToasts: true
              });
            }
            return;
          } catch (err) {
            console.error(err);
            showToast("Cloud update failed — check photo size and permissions.", "error");
            return;
          }
        }
        target.name = name;
        target.category = category;
        target.price = price;
        target.diet = diet;
        target.description = description;
        target.image = nextImage;
        showToast(`Updated "${name}".`, "success");
        if (shouldReanalyze) {
          runNutritionAnalysisForDish({ ...target }, rest, {
            recipeOverride: parsedIngredients.length ? parsedIngredients : null,
            servingOverride,
            showToasts: false
          });
        }
      }
    } else {
      if (isCloudOwner) {
        try {
          const savedDish = await createDish(cloudRest, { name, category, price, diet, description, image: chosenImage });
          showToast(`Added "${name}" — analyzing nutrition in background…`, "success");
          resetDishForm();
          // Non-blocking automatic nutrition analysis for every new cloud dish
          runNutritionAnalysisForDish(savedDish, cloudRest, {
            recipeOverride: parsedIngredients.length ? parsedIngredients : null,
            servingOverride,
            showToasts: true
          });
          return;
        } catch (err) {
          console.error(err);
          showToast("Cloud add failed — check photo size and permissions.", "error");
          return;
        }
      }
      const localDish = {
        id: `dish-${Date.now()}`,
        name,
        category,
        price,
        diet,
        description,
        image: chosenImage
      };
      rest.foods.push(localDish);
      showToast(`Added "${name}" to the menu.`, "success");
      runNutritionAnalysisForDish(localDish, rest, {
        recipeOverride: parsedIngredients.length ? parsedIngredients : null,
        servingOverride,
        showToasts: false
      });
    }

    saveState();
    resetDishForm();
    renderMenuManager();
    renderMenu();
    renderHeaderAndBadges();
  }

  /* =========================== TABLE ORDERING & KITCHEN =========================== */

  function getCartItems() {
    const rest = getActiveRestaurant();
    if (rest.isEmpty || !Array.isArray(rest.foods)) return [];
    const foodMap = new Map(rest.foods.map(f => [f.id, f]));
    const items = [];
    for (const [dishId, qty] of cart.entries()) {
      const f = foodMap.get(dishId);
      if (!f || qty <= 0) continue;
      items.push({
        dishId: f.id,
        name: f.name,
        price: Number(f.price) || 0,
        qty,
        diet: f.diet === "non-veg" ? "non-veg" : "veg"
      });
    }
    return items;
  }

  const MAX_ORDER_DISHES = 100;
  const MAX_ORDER_QTY = 99;

  function renderCardOrderRowInner(dishId, dishName = "dish") {
    const qty = cart.get(dishId) || 0;
    const safeId = escapeHtml(dishId);
    const safeName = escapeHtml(dishName);
    if (qty > 0) {
      return `
        <span class="order-row-hint">In your order</span>
        <div class="qty-stepper" aria-label="Quantity for ${safeName}">
          <button type="button" data-cart-dec="${safeId}" aria-label="Decrease quantity">−</button>
          <input type="number" class="qty-input" inputmode="numeric" min="1" max="${MAX_ORDER_QTY}" value="${qty}" data-cart-qty="${safeId}" aria-label="Quantity for ${safeName}">
          <button type="button" data-cart-inc="${safeId}" aria-label="Increase quantity">+</button>
        </div>`;
    }
    return `
      <span class="order-row-hint">Order from table</span>
      <button type="button" class="order-add-btn" data-cart-add="${safeId}">+ Add</button>`;
  }

  function updateDishCartUI(dishId) {
    const rest = getActiveRestaurant();
    const food = (rest.foods || []).find(f => f.id === dishId);
    document.querySelectorAll("[data-order-row]").forEach(el => {
      if (el.dataset.orderRow === dishId) {
        el.innerHTML = renderCardOrderRowInner(dishId, food?.name || "dish");
      }
    });
    renderCartBar();
  }

  function addToCart(dishId) {
    const rest = getActiveRestaurant();
    if (rest.isEmpty) return;
    if (!cart.has(dishId) && cart.size >= MAX_ORDER_DISHES) {
      showToast(`You can add up to ${MAX_ORDER_DISHES} different dishes per order.`, "info");
      return;
    }
    const next = Math.min(MAX_ORDER_QTY, (cart.get(dishId) || 0) + 1);
    cart.set(dishId, next);
    updateDishCartUI(dishId);
  }

  function updateCartQty(dishId, delta) {
    const cur = cart.get(dishId) || 0;
    const next = Math.min(MAX_ORDER_QTY, cur + delta);
    if (next <= 0) {
      cart.delete(dishId);
    } else {
      cart.set(dishId, next);
    }
    updateDishCartUI(dishId);
    if (!document.getElementById("orderModal").hidden) {
      renderOrderModalItems();
      if (getCartItems().length === 0) closeOrderModal();
    }
  }

  function setCartQty(dishId, rawQty) {
    const parsed = Math.round(Number(rawQty));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      cart.delete(dishId);
    } else {
      if (!cart.has(dishId) && cart.size >= MAX_ORDER_DISHES) {
        showToast(`You can add up to ${MAX_ORDER_DISHES} different dishes per order.`, "info");
        return;
      }
      cart.set(dishId, Math.min(MAX_ORDER_QTY, parsed));
    }
    updateDishCartUI(dishId);
    if (!document.getElementById("orderModal").hidden) {
      renderOrderModalItems();
      if (getCartItems().length === 0) closeOrderModal();
    }
  }

  function clearCart() {
    cart.clear();
    renderMenu();
    renderCartBar();
  }

  function renderCartBar() {
    const bar = document.getElementById("cartBar");
    if (!bar) return;
    const rest = getActiveRestaurant();
    const items = getCartItems();
    const show = !rest.isEmpty && items.length > 0 && (activeView === "rate");
    bar.hidden = !show;
    if (!show) return;
    const dishCount = items.length;
    const qtyTotal = items.reduce((s, it) => s + it.qty, 0);
    const priceTotal = items.reduce((s, it) => s + it.price * it.qty, 0);
    document.getElementById("cartBarCount").textContent = `${dishCount} dish${dishCount === 1 ? "" : "es"} · ${qtyTotal} qty`;
    document.getElementById("cartBarTotal").textContent = `₹${priceTotal}`;
  }

  function renderOrderModalItems() {
    const listEl = document.getElementById("orderItemsList");
    const totalEl = document.getElementById("orderTotalDisplay");
    const btn = document.getElementById("placeOrderBtn");
    const items = getCartItems();
    if (!items.length) {
      listEl.innerHTML = `<div class="empty-state"><strong>Your order is empty</strong>Add dishes from the menu to order from your table.</div>`;
      totalEl.textContent = "₹0";
      btn.disabled = true;
      btn.textContent = "Place Order";
      return;
    }
    const qtyTotal = items.reduce((s, it) => s + it.qty, 0);
    const total = items.reduce((s, it) => s + it.price * it.qty, 0);
    listEl.innerHTML = `
      <div class="order-items-summary">${items.length} dish${items.length === 1 ? "" : "es"} · ${qtyTotal} total item${qtyTotal === 1 ? "" : "s"}</div>
      ${items.map(it => `
        <div class="order-line-item">
          <div class="order-line-meta">
            <div class="order-line-name">${escapeHtml(it.name)}</div>
            <div class="order-line-price">₹${it.price} × ${it.qty} = ₹${it.price * it.qty}</div>
          </div>
          <div class="qty-stepper">
            <button type="button" data-cart-dec="${escapeHtml(it.dishId)}" aria-label="Decrease ${escapeHtml(it.name)}">−</button>
            <input type="number" class="qty-input" inputmode="numeric" min="1" max="${MAX_ORDER_QTY}" value="${it.qty}" data-cart-qty="${escapeHtml(it.dishId)}" aria-label="Quantity for ${escapeHtml(it.name)}">
            <button type="button" data-cart-inc="${escapeHtml(it.dishId)}" aria-label="Increase ${escapeHtml(it.name)}">+</button>
          </div>
        </div>
      `).join("")}`;
    totalEl.textContent = `₹${total}`;
    btn.disabled = false;
    btn.textContent = `Place Order · ₹${total}`;
  }

  function openOrderModal() {
    const rest = getActiveRestaurant();
    if (rest.isEmpty) {
      showToast("Please scan a restaurant QR code first.", "info");
      return;
    }
    document.getElementById("orderModalRestName").textContent = rest.name;
    const tblInput = document.getElementById("orderTableInput");
    if (!tblInput.value) {
      tblInput.value = qrTableParam || state.reviewerPrefs?.table || "";
    }
    const nameInput = document.getElementById("orderCustomerName");
    if (!nameInput.value) {
      nameInput.value = state.reviewerPrefs?.name || (currentUser?.displayName && !currentUser.displayName.includes("@") ? currentUser.displayName : "");
    }
    renderOrderModalItems();
    const modal = document.getElementById("orderModal");
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    syncBodyModalLock();
    pushModalHistory("orderModal");
  }

  function closeOrderModal(opts) {
    const modal = document.getElementById("orderModal");
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    syncBodyModalLock();
    popModalHistoryIfTop("orderModal", opts);
  }

  async function handleOrderSubmit(e) {
    e.preventDefault();
    const rest = getActiveRestaurant();
    const items = getCartItems();
    const table = document.getElementById("orderTableInput").value.trim();
    const customerName = document.getElementById("orderCustomerName").value.trim();
    const note = document.getElementById("orderNoteInput").value.trim();

    if (rest.isEmpty || !rest.id) {
      showToast("Please scan a restaurant QR code first.", "error");
      return;
    }
    if (!items.length) {
      showToast("Add at least one dish to your order.", "error");
      return;
    }
    if (!table) {
      showToast("Please enter your table number.", "error");
      document.getElementById("orderTableInput").focus();
      return;
    }

    let actingUser = currentUser;
    if (!actingUser) {
      try {
        authFallbackNeeded = false;
        actingUser = await signInWithGoogle();
        if (!actingUser) {
          showToast("Please sign in with Google to place your table order.", "error");
          return;
        }
      } catch (err) {
        const code = err?.code || "";
        if (isEmbeddedFrame() || code === "auth/popup-blocked" || code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" || code === "auth/unauthorized-domain") {
          authFallbackNeeded = true;
          renderCloudStrip();
        }
        showToast("Please sign in with Google to send your order to the kitchen.", "error");
        return;
      }
    }

    const btn = document.getElementById("placeOrderBtn");
    btn.disabled = true;
    btn.textContent = "Sending to Kitchen...";

    try {
      await createOrder({
        restaurantId: rest.id,
        table,
        customerName,
        note,
        items
      });
      state.reviewerPrefs = {
        name: customerName || state.reviewerPrefs?.name || "",
        table
      };
      saveState();
      clearCart();
      document.getElementById("orderNoteInput").value = "";
      closeOrderModal();
      showToast(
        `Order sent to ${rest.name} kitchen for Table ${table}!`,
        "success",
        "Track Order",
        () => openMyOrdersModal()
      );
    } catch (err) {
      console.error(err);
      showToast(err?.message || "Could not place order right now. Please try again.", "error");
    } finally {
      btn.disabled = false;
      renderOrderModalItems();
    }
  }

  function orderStatusLabel(status) {
    switch (status) {
      case "pending": return "Pending";
      case "preparing": return "Preparing";
      case "ready": return "Ready to Serve";
      case "served": return "Served";
      case "cancelled": return "Cancelled";
      default: return "Pending";
    }
  }

  function openMyOrdersModal() {
    const rest = getActiveRestaurant();
    document.getElementById("myOrdersRestName").textContent = rest.isEmpty ? "DineFlow" : rest.name;
    renderMyOrdersList();
    const modal = document.getElementById("myOrdersModal");
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    syncBodyModalLock();
    pushModalHistory("myOrdersModal");
  }

  function closeMyOrdersModal(opts) {
    const modal = document.getElementById("myOrdersModal");
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    syncBodyModalLock();
    popModalHistoryIfTop("myOrdersModal", opts);
  }

  /* ==================== NOTIFICATIONS & MOBILE ALERTS ==================== */

  function getNotifStorageKey() {
    return currentUser ? `foodRate_notifs_${currentUser.uid}` : "";
  }

  const DEFAULT_ALERT_STYLES = {
    order: "fullscreen",
    table: "fullscreen",
    payment: "popup",
    review: "banner",
    access: "popup"
  };
  const VALID_VIBRATE_LEVELS = new Set(["off", "light", "strong", "alarm"]);
  const VALID_ALERT_STYLES = new Set(["fullscreen", "popup", "banner", "off"]);

  function getNotifPrefsStorageKey() {
    return currentUser ? `foodRate_notifPrefs_${currentUser.uid}` : NOTIF_PREFS_KEY;
  }

  function normalizeNotifPrefs(parsed) {
    const rawVib = String(parsed?.vibrateLevel || (parsed?.vibrate === false ? "off" : "strong"));
    const vibrateLevel = VALID_VIBRATE_LEVELS.has(rawVib) ? rawVib : "strong";
    const styles = {};
    for (const [k, def] of Object.entries(DEFAULT_ALERT_STYLES)) {
      const sv = String(parsed?.styles?.[k] || def);
      styles[k] = VALID_ALERT_STYLES.has(sv) ? sv : def;
    }
    return {
      sound: parsed?.sound !== false,
      vibrate: vibrateLevel !== "off",
      vibrateLevel,
      loud: Boolean(parsed?.loud),
      repeatAlert: Boolean(parsed?.repeatAlert),
      styles
    };
  }

  function loadNotifPrefs() {
    try {
      const raw = localStorage.getItem(getNotifPrefsStorageKey()) || localStorage.getItem(NOTIF_PREFS_KEY);
      notifPrefs = raw ? normalizeNotifPrefs(JSON.parse(raw)) : normalizeNotifPrefs(null);
    } catch (_) {
      notifPrefs = normalizeNotifPrefs(null);
    }
  }

  let webPushActive = false;
  let webPushEndpoint = "";
  let webPushSyncTimer = null;

  function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const rawData = window.atob(base64);
    const out = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i++) out[i] = rawData.charCodeAt(i);
    return out;
  }

  function isWebPushSupported() {
    return Boolean(
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window
    );
  }

  async function syncWebPushSubscription() {
    if (!currentUser || !isWebPushSupported() || Notification.permission !== "granted") {
      webPushActive = false;
      return false;
    }
    try {
      const reg = await navigator.serviceWorker.ready;
      if (!reg?.pushManager) return false;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const keyRes = await fetch("/api/push/public-key", { cache: "no-store" });
        const keyData = await keyRes.json().catch(() => ({}));
        if (!keyRes.ok || !keyData.publicKey) return false;
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyData.publicKey)
        });
      }
      const token = await getCurrentUserIdToken();
      if (!token || !sub) return false;
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ subscription: sub.toJSON(), prefs: notifPrefs })
      });
      if (res.ok) {
        webPushActive = true;
        webPushEndpoint = sub.endpoint || "";
        renderNotifSettings();
        return true;
      }
    } catch (_) {}
    return false;
  }

  function syncWebPushPrefs() {
    if (!currentUser || !webPushActive || !webPushEndpoint) return;
    if (webPushSyncTimer) clearTimeout(webPushSyncTimer);
    webPushSyncTimer = setTimeout(async () => {
      try {
        const token = await getCurrentUserIdToken();
        if (!token) return;
        await fetch("/api/push/prefs", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ endpoint: webPushEndpoint, prefs: notifPrefs })
        }).catch(() => {});
      } catch (_) {}
    }, 350);
  }

  async function unsubscribeWebPush() {
    try {
      const ep = webPushEndpoint;
      if (isWebPushSupported()) {
        const reg = await navigator.serviceWorker.getRegistration("/");
        const sub = reg?.pushManager ? await reg.pushManager.getSubscription() : null;
        if (sub) {
          const endpoint = sub.endpoint || ep;
          const token = await getCurrentUserIdToken().catch(() => "");
          if (token && endpoint) {
            await fetch("/api/push/unsubscribe", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify({ endpoint })
            }).catch(() => {});
          }
          await sub.unsubscribe().catch(() => {});
        }
      }
    } catch (_) {}
    webPushActive = false;
    webPushEndpoint = "";
  }

  function saveNotifPrefs() {
    try {
      notifPrefs = normalizeNotifPrefs(notifPrefs);
      localStorage.setItem(getNotifPrefsStorageKey(), JSON.stringify(notifPrefs));
      localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(notifPrefs));
    } catch (_) {}
    syncWebPushPrefs();
  }

  function getSeenNotifStorageKey() {
    return currentUser ? `dineflow_seenNotifs_${currentUser.uid}` : "";
  }

  let seenNotifState = { reviews: [], orders: [], access: [], tags: [] };
  let notifSessionStartMs = Date.now();
  let reviewsBaselineMs = 0;
  let ordersBaselineMs = 0;
  let accessBaselineMs = 0;

  function loadSeenNotifState() {
    const key = getSeenNotifStorageKey();
    if (!key) {
      seenNotifState = { reviews: [], orders: [], access: [], tags: [] };
      return;
    }
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : null;
      seenNotifState = {
        reviews: Array.isArray(parsed?.reviews) ? parsed.reviews.slice(-300) : [],
        orders: Array.isArray(parsed?.orders) ? parsed.orders.slice(-300) : [],
        access: Array.isArray(parsed?.access) ? parsed.access.slice(-300) : [],
        tags: Array.isArray(parsed?.tags) ? parsed.tags.slice(-300) : []
      };
    } catch (_) {
      seenNotifState = { reviews: [], orders: [], access: [], tags: [] };
    }
  }

  function saveSeenNotifState() {
    const key = getSeenNotifStorageKey();
    if (!key) return;
    try {
      seenNotifState.reviews = seenNotifState.reviews.slice(-300);
      seenNotifState.orders = seenNotifState.orders.slice(-300);
      seenNotifState.access = seenNotifState.access.slice(-300);
      seenNotifState.tags = seenNotifState.tags.slice(-300);
      localStorage.setItem(key, JSON.stringify(seenNotifState));
    } catch (_) {}
  }

  function hasSeenNotifKey(bucket, key) {
    if (!key) return false;
    return Array.isArray(seenNotifState[bucket]) && seenNotifState[bucket].includes(key);
  }

  function markSeenNotifKeys(bucket, keys) {
    if (!Array.isArray(seenNotifState[bucket])) seenNotifState[bucket] = [];
    let changed = false;
    keys.forEach(k => {
      if (k && !seenNotifState[bucket].includes(k)) {
        seenNotifState[bucket].push(k);
        changed = true;
      }
    });
    if (changed) saveSeenNotifState();
  }

  function loadNotifications() {
    const key = getNotifStorageKey();
    loadSeenNotifState();
    if (!key) {
      notifications = [];
      return;
    }
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      const list = Array.isArray(parsed) ? parsed : [];
      const seenTags = new Set();
      const deduped = [];
      for (const item of list) {
        if (!item) continue;
        const t = item.tag || "";
        if (t && seenTags.has(t)) continue;
        if (t) seenTags.add(t);
        deduped.push(item);
        if (deduped.length >= NOTIF_MAX_ITEMS) break;
      }
      notifications = deduped;
      if (seenTags.size) markSeenNotifKeys("tags", Array.from(seenTags));
    } catch (_) {
      notifications = [];
    }
  }

  function saveNotifications() {
    const key = getNotifStorageKey();
    if (!key) return;
    try {
      localStorage.setItem(key, JSON.stringify(notifications.slice(0, NOTIF_MAX_ITEMS)));
    } catch (_) {}
  }

  function canSeeNotifBell() {
    if (!currentUser) return false;
    return isCurrentUserOwner() || currentUser.uid === ADMIN_UID || Object.keys(cloudRestaurants).length > 0;
  }

  function updateNotifBell() {
    const btn = document.getElementById("notifBellBtn");
    const badge = document.getElementById("notifUnreadBadge");
    if (!btn || !badge) return;
    const visible = canSeeNotifBell();
    btn.hidden = !visible;
    const unread = notifications.filter(n => !n.read).length;
    badge.hidden = !visible || unread === 0;
    badge.textContent = unread > 99 ? "99+" : String(unread);
  }

  function playNotifChime(forceLoud = false) {
    if (!notifPrefs.sound && !forceLoud) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const isLoud = Boolean(forceLoud || notifPrefs.loud);
      const notes = isLoud ? [783.99, 987.77, 1174.66, 783.99, 987.77, 1174.66] : [659.25, 880];
      const peak = isLoud ? 0.28 : 0.16;
      const gap = isLoud ? 0.16 : 0.14;
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = isLoud ? "triangle" : "sine";
        const t = now + i * gap + (isLoud && i >= 3 ? 0.12 : 0);
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(peak, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.30);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.32);
      });
      setTimeout(() => { ctx.close().catch(() => {}); }, isLoud ? 1550 : 700);
    } catch (_) {
      // Autoplay policies may block audio before first gesture
    }
  }

  function getVibratePattern(levelOverride = null) {
    const level = levelOverride || notifPrefs.vibrateLevel || (notifPrefs.vibrate ? "strong" : "off");
    if (level === "off") return [];
    if (level === "light") return [120, 60, 120];
    if (level === "alarm") return [500, 120, 500, 120, 500, 150, 700];
    return [300, 100, 300, 100, 300]; // strong (default)
  }

  function vibratePhone(levelOverride = null) {
    const pattern = getVibratePattern(levelOverride);
    if (!pattern.length) return;
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch (_) {}
  }

  function getAlertStyleForType(type) {
    const k = ["order", "table", "payment", "review", "access"].includes(type) ? type : "review";
    const s = notifPrefs.styles?.[k] || DEFAULT_ALERT_STYLES[k];
    return VALID_ALERT_STYLES.has(s) ? s : DEFAULT_ALERT_STYLES[k];
  }

  const ALERT_META = {
    order: { icon: "🍽", kicker: "New Food Order", openLabel: "View Orders" },
    table: { icon: "🔔", kicker: "Table Service", openLabel: "View Table Request" },
    payment: { icon: "₹", kicker: "Payment Alert", openLabel: "Verify Payment" },
    review: { icon: "★", kicker: "New Rating", openLabel: "View Insights" },
    access: { icon: "🔑", kicker: "Owner Access", openLabel: "Review Request" }
  };

  let alertBannerTimer = null;
  let alertRepeatTimer = null;
  let alertRepeatCount = 0;
  let activeAlertView = "";

  function stopAlertRepeatLoop() {
    if (alertRepeatTimer) {
      clearInterval(alertRepeatTimer);
      alertRepeatTimer = null;
    }
    alertRepeatCount = 0;
  }

  function dismissAlertBanner() {
    if (alertBannerTimer) { clearTimeout(alertBannerTimer); alertBannerTimer = null; }
    const el = document.getElementById("alertBannerToast");
    if (el) el.hidden = true;
  }

  function dismissAlertOverlay() {
    stopAlertRepeatLoop();
    const modal = document.getElementById("alertOverlayModal");
    if (modal) {
      modal.hidden = true;
      modal.setAttribute("aria-hidden", "true");
      modal.classList.remove("is-fullscreen");
    }
    try { if (navigator.vibrate) navigator.vibrate(0); } catch (_) {}
    syncBodyModalLock();
  }

  function showAlertBanner({ type, title, body, view }) {
    const el = document.getElementById("alertBannerToast");
    if (!el) return;
    const meta = ALERT_META[type] || ALERT_META.order;
    const iconEl = document.getElementById("alertBannerIcon");
    const titleEl = document.getElementById("alertBannerTitle");
    const bodyEl = document.getElementById("alertBannerBody");
    const openBtn = document.getElementById("alertBannerOpenBtn");
    if (iconEl) iconEl.textContent = meta.icon;
    if (titleEl) titleEl.textContent = String(title || "DineFlow Alert");
    if (bodyEl) bodyEl.textContent = String(body || "");
    if (openBtn) openBtn.textContent = "Open";
    activeAlertView = view || "orders";
    el.hidden = false;
    if (alertBannerTimer) clearTimeout(alertBannerTimer);
    alertBannerTimer = setTimeout(dismissAlertBanner, 6500);
  }

  function showAlertOverlay({ type, title, body, view, isFullscreen = false }) {
    const modal = document.getElementById("alertOverlayModal");
    if (!modal) return;
    const meta = ALERT_META[type] || ALERT_META.order;
    const iconEl = document.getElementById("alertOverlayIcon");
    const kickerEl = document.getElementById("alertOverlayKicker");
    const titleEl = document.getElementById("alertOverlayTitle");
    const bodyEl = document.getElementById("alertOverlayBody");
    const openBtn = document.getElementById("alertOverlayOpenBtn");
    if (iconEl) iconEl.textContent = meta.icon;
    if (kickerEl) kickerEl.textContent = meta.kicker;
    if (titleEl) titleEl.textContent = String(title || "New Alert");
    if (bodyEl) bodyEl.textContent = String(body || "");
    if (openBtn) openBtn.textContent = meta.openLabel;
    activeAlertView = view || "orders";

    modal.classList.toggle("is-fullscreen", Boolean(isFullscreen));
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    syncBodyModalLock();
    pushModalHistory("alertOverlayModal");

    stopAlertRepeatLoop();
    if (notifPrefs.repeatAlert) {
      alertRepeatTimer = setInterval(() => {
        alertRepeatCount += 1;
        if (alertRepeatCount > 5 || modal.hidden) {
          stopAlertRepeatLoop();
          return;
        }
        playNotifChime();
        vibratePhone();
      }, 4000);
    }
  }

  async function triggerSystemNotification({ type, title, body, view, tag }) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const style = getAlertStyleForType(type);
    if (style === "off") return;
    const pattern = getVibratePattern();
    const options = {
      body: String(body || "").slice(0, 180),
      icon: "/assets/dineflow-cloche-192.png",
      badge: "/assets/dineflow-cloche-192.png",
      tag: tag || `foodrate-${view || "alert"}-${Date.now()}`,
      renotify: true,
      requireInteraction: style === "fullscreen" || style === "popup",
      vibrate: pattern.length ? pattern : undefined,
      actions: [
        { action: "open", title: "Open" },
        { action: "dismiss", title: "Dismiss" }
      ],
      data: { view: view || "rate" }
    };
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration("/");
        if (reg && typeof reg.showNotification === "function") {
          await reg.showNotification(title, options);
          return;
        }
      }
      new Notification(title, options);
    } catch (err) {
      console.warn("System notification fallback warning:", err);
    }
  }

  function pushNotification({ type, title, body, view, tag }) {
    if (tag && (hasSeenNotifKey("tags", tag) || notifications.some(n => n.tag && n.tag === tag))) {
      return false;
    }
    const safeType = ["order", "table", "payment", "access", "review"].includes(type) ? type : "review";
    const safeView = ["insights", "orders", "owner-auth", "rate"].includes(view) ? view : "rate";
    const entry = {
      id: `${safeType}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tag: tag || "",
      type: safeType,
      title: String(title || "DineFlow Alert").slice(0, 90),
      body: String(body || "").slice(0, 200),
      view: safeView,
      read: false,
      createdAt: Date.now()
    };
    notifications.unshift(entry);
    if (notifications.length > NOTIF_MAX_ITEMS) notifications = notifications.slice(0, NOTIF_MAX_ITEMS);
    if (tag) markSeenNotifKeys("tags", [tag]);
    saveNotifications();
    updateNotifBell();

    const style = getAlertStyleForType(safeType);
    if (style !== "off") {
      playNotifChime();
      vibratePhone();
      triggerSystemNotification({ type: safeType, title: entry.title, body: entry.body, view: safeView, tag });
      if (style === "fullscreen") {
        showAlertOverlay({ type: safeType, title: entry.title, body: entry.body, view: safeView, isFullscreen: true });
      } else if (style === "popup") {
        showAlertOverlay({ type: safeType, title: entry.title, body: entry.body, view: safeView, isFullscreen: false });
      } else if (style === "banner") {
        showAlertBanner({ type: safeType, title: entry.title, body: entry.body, view: safeView });
      }
    }
    if (!document.getElementById("notifModal").hidden) renderNotifList();
    return true;
  }

  function renderNotifSettings() {
    const pill = document.getElementById("notifStatusPill");
    const enableBtn = document.getElementById("enableNotifBtn");
    const soundBtn = document.getElementById("notifSoundToggle");
    const loudBtn = document.getElementById("notifLoudToggle");
    const repeatBtn = document.getElementById("notifRepeatToggle");
    if (!pill || !enableBtn) return;

    if (!("Notification" in window)) {
      pill.textContent = "Phone Alerts: Unsupported";
      pill.className = "notif-status-pill is-blocked";
      enableBtn.hidden = true;
    } else if (Notification.permission === "granted") {
      pill.textContent = webPushActive ? "Closed-App Push: Active" : "Phone Alerts: Active";
      pill.className = "notif-status-pill is-on";
      enableBtn.hidden = true;
    } else if (Notification.permission === "denied") {
      pill.textContent = "Phone Alerts: Blocked";
      pill.className = "notif-status-pill is-blocked";
      enableBtn.hidden = true;
    } else {
      pill.textContent = "Phone Alerts: Off";
      pill.className = "notif-status-pill";
      enableBtn.hidden = false;
    }

    if (soundBtn) {
      soundBtn.classList.toggle("is-on", notifPrefs.sound);
      soundBtn.setAttribute("aria-pressed", String(notifPrefs.sound));
      soundBtn.textContent = notifPrefs.sound ? "Sound: On" : "Sound: Off";
    }
    if (loudBtn) {
      loudBtn.classList.toggle("is-on", Boolean(notifPrefs.loud));
      loudBtn.setAttribute("aria-pressed", String(Boolean(notifPrefs.loud)));
      loudBtn.textContent = notifPrefs.loud ? "Loud Bell: On" : "Loud Bell: Off";
    }
    if (repeatBtn) {
      repeatBtn.classList.toggle("is-on", Boolean(notifPrefs.repeatAlert));
      repeatBtn.setAttribute("aria-pressed", String(Boolean(notifPrefs.repeatAlert)));
      repeatBtn.textContent = notifPrefs.repeatAlert ? "Repeat: On" : "Repeat: Off";
    }
    document.querySelectorAll("[data-vib-level]").forEach(btn => {
      const lv = btn.getAttribute("data-vib-level");
      const active = (notifPrefs.vibrateLevel || "strong") === lv;
      btn.classList.toggle("is-on", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll("[data-notif-style]").forEach(sel => {
      const k = sel.getAttribute("data-notif-style");
      if (k && notifPrefs.styles?.[k]) sel.value = notifPrefs.styles[k];
    });
  }

  function renderNotifList() {
    const listEl = document.getElementById("notifList");
    if (!listEl) return;
    if (!notifications.length) {
      listEl.innerHTML = `<div class="notif-empty">No alerts yet. New dish ratings/reviews, table food orders, waiter/bill calls, payments, and owner access requests will appear here live.</div>`;
      return;
    }
    const iconFor = type => (ALERT_META[type]?.icon || "★");
    listEl.innerHTML = notifications.map(n => `
      <button type="button" class="notif-item is-${escapeHtml(n.type)} ${n.read ? "" : "is-unread"}" data-notif-id="${escapeHtml(n.id)}">
        <span class="notif-item-icon" aria-hidden="true">${iconFor(n.type)}</span>
        <span class="notif-item-copy">
          <span class="notif-item-head">
            <strong>${escapeHtml(n.title)}</strong>
            <span class="notif-item-time">${escapeHtml(formatRelativeTime(n.createdAt))}</span>
          </span>
          <span class="notif-item-body">${escapeHtml(n.body)}</span>
        </span>
        ${n.read ? "" : `<span class="notif-dot" aria-label="Unread"></span>`}
      </button>
    `).join("");
  }

  function openNotifModal() {
    renderNotifSettings();
    renderNotifList();
    const modal = document.getElementById("notifModal");
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    syncBodyModalLock();
    pushModalHistory("notifModal");
  }

  function closeNotifModal(opts) {
    const modal = document.getElementById("notifModal");
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    syncBodyModalLock();
    popModalHistoryIfTop("notifModal", opts);
  }

  async function requestNotifPermission() {
    if (!("Notification" in window)) {
      showToast("This browser does not support phone notifications.", "error");
      return;
    }
    try {
      const result = await Notification.requestPermission();
      renderNotifSettings();
      if (result === "granted") {
        showToast("Phone alerts enabled!", "success");
        syncWebPushSubscription().catch(() => {});
        playNotifChime();
        vibratePhone();
        triggerSystemNotification({
          title: "DineFlow Alerts Active",
          body: "You'll be notified for new dish ratings/reviews, table orders, and owner access requests.",
          view: isCurrentUserOwner() ? "insights" : "owner-auth",
          tag: "foodrate-alerts-enabled"
        });
      } else if (result === "denied") {
        showToast("Notifications blocked — enable them in Chrome site settings.", "error");
      }
    } catch (err) {
      console.warn("Permission request failed:", err);
      showToast("Could not request notification permission.", "error");
    }
  }

  function handleNotifViewJump(view) {
    if (!view) return;
    if (view === "owner-auth") {
      switchView("owner-auth");
      return;
    }
    if ((view === "orders" || view === "insights") && !isCurrentUserOwner()) {
      pendingNotifView = view;
      return;
    }
    pendingNotifView = "";
    switchView(view);
  }

  /* ==================== UPI QR PAYMENTS ==================== */

  function isValidUpiIdFormat(val) {
    const clean = String(val || "").trim();
    return Boolean(clean && clean.length <= 80 && /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/.test(clean));
  }

  function sanitizeUpiPayeeLocal(val) {
    return String(val || "").replace(/[\r\n@]+/g, " ").trim().slice(0, 60);
  }

  function maskUpiId(upiId) {
    const clean = String(upiId || "").trim();
    if (!clean) return "";
    const atIdx = clean.indexOf("@");
    if (atIdx <= 0) return "****";
    const handle = clean.slice(atIdx + 1).trim();
    return handle ? `****@${handle}` : "****";
  }

  function getActiveUpiDetails(restId = null) {
    const rest = restId ? (cloudRestaurants[restId] || state.restaurants[restId]) : getActiveRestaurant();
    const targetId = rest?.id || restId || "";
    const cloud = targetId ? cloudRestaurants[targetId] : null;
    const rawUpi = String(cloud?.upiId ?? rest?.upiId ?? "").trim();
    const upiId = isValidUpiIdFormat(rawUpi) ? rawUpi : "";
    const payeeName = sanitizeUpiPayeeLocal(cloud?.upiPayeeName ?? rest?.upiPayeeName ?? rest?.name ?? "DineFlow") || "DineFlow";
    return {
      restId: targetId,
      restName: rest?.name || "DineFlow",
      upiId,
      maskedUpiId: maskUpiId(upiId),
      payeeName
    };
  }

  function buildUpiUri({ upiId, payeeName, amount, note }) {
    const cleanPa = String(upiId || "").trim();
    const cleanPn = String(payeeName || "DineFlow").replace(/[^a-zA-Z0-9 .,'&-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 50) || "DineFlow";
    const parts = [
      `pa=${encodeURIComponent(cleanPa)}`,
      `pn=${encodeURIComponent(cleanPn)}`
    ];
    const num = Number(amount);
    if (Number.isFinite(num) && num > 0) {
      parts.push(`am=${(Math.round(num * 100) / 100).toFixed(2)}`);
    }
    parts.push("cu=INR");
    if (note) {
      const cleanNote = String(note).replace(/[^a-zA-Z0-9 .,'&-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 45);
      if (cleanNote) parts.push(`tn=${encodeURIComponent(cleanNote)}`);
    }
    return `upi://pay?${parts.join("&")}`;
  }

  function renderUpiQrInto(container, uri, size = 184, correctLevel = null) {
    if (!container) return;
    container.innerHTML = "";
    if (!uri) return;
    if (typeof window.QRCode === "function") {
      const level = correctLevel !== null
        ? correctLevel
        : (String(uri).length > 180 ? window.QRCode.CorrectLevel.L : window.QRCode.CorrectLevel.M);
      new window.QRCode(container, {
        text: uri,
        width: size,
        height: size,
        colorDark: "#0b1122",
        colorLight: "#ffffff",
        correctLevel: level
      });
    } else {
      container.innerHTML = `<span style="color:#111;font-size:12px;padding:8px;">QR library loading — tap the button below to open your UPI app.</span>`;
    }
  }

  let payTargetOrderId = null;

  function isOrderPaid(order) {
    return Boolean(order && order.paymentStatus === "paid");
  }

  function isOrderClaimed(order) {
    return Boolean(order && order.paymentStatus === "claimed");
  }

  function normalizePaymentStatus(order) {
    if (isOrderPaid(order)) return "paid";
    if (isOrderClaimed(order)) return "claimed";
    return "unpaid";
  }

  function maskUpiRef(ref) {
    const clean = String(ref || "").replace(/\s+/g, "").trim();
    if (!clean) return "";
    if (clean.length <= 4) return clean;
    return `••••${clean.slice(-4)}`;
  }

  function formatUtrDisplay(ref) {
    const clean = String(ref || "").replace(/[^0-9]/g, "").slice(0, 12);
    if (!clean) return "";
    return clean.replace(/(\d{4})(?=\d)/g, "$1 ");
  }

  function formatPaymentMethodLabel(method) {
    if (method === "upi") return "UPI QR";
    if (method === "cash") return "Cash";
    return "Paid";
  }

  function formatPaymentBadgeText(order) {
    if (isOrderPaid(order)) {
      const autoTag = order.razorpayPaymentId ? " (Auto-verified)" : "";
      return `✓ Payment Done · ${formatPaymentMethodLabel(order.paymentMethod)}${autoTag}`;
    }
    if (isOrderClaimed(order)) {
      return "UPI Claimed";
    }
    return "Payment Pending";
  }

  function computeOrderDisplayTotal(order) {
    const rest = getActiveRestaurant();
    const foodMap = new Map((rest.foods || []).map(f => [f.id, f]));
    const items = Array.isArray(order?.items) ? order.items : [];
    const total = items.reduce((s, it) => {
      const dish = foodMap.get(it.dishId);
      const unit = dish ? (Number(dish.price) || 0) : (Number(it.price) || 0);
      return s + unit * (Number(it.qty) || 1);
    }, 0);
    return Math.round(total * 100) / 100;
  }

  function getPayableCustomerOrders() {
    return customerOrders.filter(o => o.status !== "cancelled" && normalizePaymentStatus(o) === "unpaid");
  }

  function getSuggestedPayAmount(targetOrderId = null) {
    if (targetOrderId) {
      const target = customerOrders.find(o => o.id === targetOrderId);
      if (target) return computeOrderDisplayTotal(target);
    }
    const activeUnpaid = getPayableCustomerOrders();
    if (activeUnpaid.length > 0) {
      return Math.round(activeUnpaid.reduce((sum, o) => sum + computeOrderDisplayTotal(o), 0) * 100) / 100;
    }
    const cartItems = getCartItems();
    if (cartItems.length > 0) {
      return Math.round(cartItems.reduce((s, it) => s + it.price * it.qty, 0) * 100) / 100;
    }
    return 0;
  }

  function updateUpiBar() {
    const bar = document.getElementById("upiQrBar");
    const heroBtn = document.getElementById("openPayModalBtn");
    const rest = getActiveRestaurant();
    const isEmpty = Boolean(rest.isEmpty || !rest.id);
    if (!bar || !heroBtn) return;

    if (isEmpty) {
      bar.hidden = true;
      heroBtn.hidden = true;
      return;
    }

    const upi = getActiveUpiDetails();
    const ownerMode = isCurrentUserOwner();

    if (upi.upiId) {
      heroBtn.hidden = false;
      heroBtn.textContent = "Pay Bill (UPI QR)";
      bar.hidden = !ownerMode;
      if (ownerMode) {
        document.getElementById("upiQrBarKicker").textContent = "Direct Bank UPI Payment";
        document.getElementById("upiQrBarTitle").textContent = `Pay ${upi.payeeName} via UPI QR`;
        document.getElementById("upiQrBarSub").textContent = `UPI ID: ${upi.upiId} · GPay, PhonePe, Paytm, BHIM`;
        document.getElementById("upiQrBarBtn").textContent = "Show UPI QR";
      }
    } else if (ownerMode) {
      heroBtn.hidden = false;
      heroBtn.textContent = "Set Up UPI QR";
      bar.hidden = false;
      document.getElementById("upiQrBarKicker").textContent = "Accept Payments";
      document.getElementById("upiQrBarTitle").textContent = "Connect your UPI ID to receive payments";
      document.getElementById("upiQrBarSub").textContent = "Customers can scan your QR right after eating & rating.";
      document.getElementById("upiQrBarBtn").textContent = "Add UPI ID";
    } else {
      heroBtn.hidden = true;
      bar.hidden = true;
    }
  }

  function renderPayModalQr() {
    const upi = getActiveUpiDetails();
    if (!upi.upiId) return;
    const rawAmount = document.getElementById("payAmountInput").value;
    const rawNum = Number(rawAmount);
    const amount = Number.isFinite(rawNum) && rawNum > 0 ? Math.min(1000000, rawNum) : 0;
    const targetOrder = payTargetOrderId ? customerOrders.find(o => o.id === payTargetOrderId) : null;
    const tbl = targetOrder?.table || qrTableParam || state.reviewerPrefs?.table || "";
    const note = tbl ? `${upi.restName} Table ${tbl}` : `${upi.restName} Bill`;
    const uri = buildUpiUri({
      upiId: upi.upiId,
      payeeName: isCurrentUserOwner(upi.restId) ? upi.payeeName : upi.restName,
      amount,
      note
    });
    renderUpiQrInto(document.getElementById("payUpiQrBox"), uri, 184);
    const linkEl = document.getElementById("payUpiDeepLink");
    linkEl.href = uri;
    linkEl.textContent = amount > 0
      ? `Pay ₹${Math.round(amount * 100) / 100} in UPI App (GPay / PhonePe / Paytm)`
      : "Open UPI App (GPay / PhonePe / Paytm)";
  }

  const razorpayStatusCacheByRest = new Map();
  let billRazorpayPollTimer = null;
  let payRazorpayPollTimer = null;
  let activeRazorpayBillKey = "";
  let activeRazorpayPayKey = "";
  let activePayOrder = null;

  function stopBillRazorpayPolling() {
    if (billRazorpayPollTimer) {
      clearInterval(billRazorpayPollTimer);
      billRazorpayPollTimer = null;
    }
    activeRazorpayBillKey = "";
  }

  function stopPayRazorpayPolling() {
    if (payRazorpayPollTimer) {
      clearInterval(payRazorpayPollTimer);
      payRazorpayPollTimer = null;
    }
    activeRazorpayPayKey = "";
  }

  async function getRazorpayStatus(restaurantId = "", force = false) {
    const cacheKey = String(restaurantId || "__global__");
    if (razorpayStatusCacheByRest.has(cacheKey) && !force) {
      return razorpayStatusCacheByRest.get(cacheKey);
    }
    try {
      const qs = restaurantId ? `?restaurantId=${encodeURIComponent(restaurantId)}` : "";
      const res = await fetch(`/api/payments/razorpay/status${qs}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        razorpayStatusCacheByRest.set(cacheKey, data);
        return data;
      }
    } catch (_) {}
    return { configured: false, webhookConfigured: false, mode: "unconfigured", restaurantAllowed: false };
  }

  async function attachRazorpayQrToSurface({
    order,
    qrBox,
    qrSize,
    captionEl,
    deepLinkEl,
    statusNoteEl,
    surface, // "bill" | "pay"
    onReady = null
  }) {
    const isBill = surface === "bill";
    const key = `${order.id}:${order.razorpayQrId || ""}:${order.paymentStatus || "unpaid"}`;
    if (isBill && activeRazorpayBillKey === key && billRazorpayPollTimer) return;
    if (!isBill && activeRazorpayPayKey === key && payRazorpayPollTimer) return;

    if (isBill) stopBillRazorpayPolling(); else stopPayRazorpayPolling();
    if (!order || order.paymentStatus === "paid" || order.status === "cancelled") return;

    const status = await getRazorpayStatus(order.restaurantId || "", false);
    if (!status.configured || !status.restaurantAllowed) {
      if (statusNoteEl) {
        if (isBill && isCurrentUserOwner(order.restaurantId) && !status.configured) {
          statusNoteEl.hidden = false;
          statusNoteEl.style.color = "#FFB547";
          statusNoteEl.textContent = "Auto-PAID webhook ready: add RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET & RAZORPAY_WEBHOOK_SECRET on Cloud Run to switch this QR to auto-verified Razorpay UPI.";
        } else {
          statusNoteEl.hidden = true;
        }
      }
      return;
    }

    const idToken = await getCurrentUserIdToken();
    if (!idToken) return;

    const isStillActive = () => isBill
      ? (activeBillOrder && activeBillOrder.id === order.id)
      : (activePayOrder && activePayOrder.id === order.id);

    if (!isStillActive()) return;
    if (isBill) activeRazorpayBillKey = key; else activeRazorpayPayKey = key;

    try {
      if (captionEl) captionEl.textContent = "Generating verified UPI QR…";
      const res = await fetch("/api/payments/razorpay/create-qr", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({ orderId: order.id })
      });
      const data = await res.json().catch(() => ({}));
      if (!isStillActive()) return;

      if (!res.ok || !data.ok) {
        if (isBill) activeRazorpayBillKey = ""; else activeRazorpayPayKey = "";
        if (statusNoteEl) {
          statusNoteEl.hidden = false;
          statusNoteEl.style.color = "#FFB547";
          statusNoteEl.textContent = data.error || "Using direct UPI QR fallback right now.";
        }
        return;
      }

      if (data.alreadyPaid) {
        if (typeof onReady === "function") onReady(data, status);
        if (captionEl) captionEl.textContent = "Payment Done (UPI QR · Auto-verified)";
        if (deepLinkEl) deepLinkEl.hidden = true;
        if (statusNoteEl) statusNoteEl.hidden = true;
        if (isBill) stopBillRazorpayPolling(); else stopPayRazorpayPolling();
        return;
      }

      const boundKey = `${order.id}:${data.qrId || order.razorpayQrId || ""}:unpaid`;
      if (isBill) activeRazorpayBillKey = boundKey; else activeRazorpayPayKey = boundKey;

      if (typeof onReady === "function") onReady(data, status);

      if (qrBox && data.imageUrl) {
        qrBox.innerHTML = `<img src="${escapeHtml(data.imageUrl)}" alt="Razorpay UPI QR" style="width:${qrSize}px;height:${qrSize}px;object-fit:contain;border-radius:8px;background:#fff;display:block;margin:0 auto;">`;
      }
      if (captionEl) {
        captionEl.textContent = `Razorpay UPI QR (${status.mode === "live" ? "Live" : "Test"})${data.amountInr ? ` · ₹${data.amountInr}` : ""}`;
      }
      if (deepLinkEl) deepLinkEl.hidden = true;
      if (!isBill) {
        const utrBox = document.getElementById("payUtrClaimSection");
        if (utrBox) utrBox.hidden = true;
      }
      if (statusNoteEl) {
        statusNoteEl.hidden = false;
        statusNoteEl.style.color = "#38C98A";
        statusNoteEl.textContent = "Scan with GPay / PhonePe / Paytm — automatically marks PAID (UPI) once the bank confirms.";
      }

      const timerId = setInterval(async () => {
        if (!isStillActive()) {
          if (isBill) stopBillRazorpayPolling(); else stopPayRazorpayPolling();
          return;
        }
        const tok = await getCurrentUserIdToken();
        if (!tok) return;
        try {
          const pollRes = await fetch(`/api/payments/razorpay/qr-status?orderId=${encodeURIComponent(order.id)}`, {
            headers: { Authorization: `Bearer ${tok}` }
          });
          if (pollRes.ok) {
            const pData = await pollRes.json();
            if (pData.paid) {
              if (isBill) stopBillRazorpayPolling(); else stopPayRazorpayPolling();
              showToast("Payment received! Order automatically marked PAID (UPI).", "success");
            }
          }
        } catch (_) {}
      }, 5000);

      if (isBill) billRazorpayPollTimer = timerId; else payRazorpayPollTimer = timerId;
    } catch (_) {
      if (isBill) activeRazorpayBillKey = ""; else activeRazorpayPayKey = "";
    }
  }

  function openPayModalForOrder(order) {
    if (!order) return;
    activePayOrder = order;
    const rest = getActiveRestaurant();
    const foodMap = new Map((rest.foods || []).map(f => [f.id, f]));
    const items = Array.isArray(order.items) ? order.items : [];
    const amt = items.reduce((sum, it) => {
      const dish = foodMap.get(it.dishId);
      const unit = dish ? (Number(dish.price) || 0) : (Number(it.price) || 0);
      return sum + unit * (Number(it.qty) || 1);
    }, 0) || Number(order.total || 0);
    openPayModal(amt > 0 ? amt : null, order);
  }


  function renderPayUtrSection() {
    const section = document.getElementById("payUtrClaimSection");
    const form = document.getElementById("payUtrForm");
    const selectField = document.getElementById("payOrderSelectField");
    const selectEl = document.getElementById("payOrderSelect");
    const summaryEl = document.getElementById("payUtrTargetSummary");
    const noteEl = document.getElementById("payUtrNoOrdersNote");
    if (!section || !form || !selectField || !selectEl || !summaryEl || !noteEl) return;

    const payable = getPayableCustomerOrders();
    if (!currentUser) {
      form.hidden = true;
      noteEl.hidden = false;
      noteEl.textContent = "Sign in with Google and place a table order to link your 12-digit UPI UTR receipt directly to your order.";
      payTargetOrderId = null;
      return;
    }

    if (!payable.length) {
      form.hidden = true;
      noteEl.hidden = false;
      const hasClaimed = customerOrders.some(o => o.status !== "cancelled" && isOrderClaimed(o));
      const hasPaid = customerOrders.some(o => isOrderPaid(o));
      noteEl.textContent = hasClaimed
        ? "Your UTR claim is already submitted! The restaurant will confirm Payment Done shortly — check My Orders for live status."
        : hasPaid
          ? "All your active table orders are already marked Payment Done."
          : "Place a table order first, or show your UPI payment receipt to staff at the counter.";
      payTargetOrderId = null;
      return;
    }

    if (!payTargetOrderId || !payable.some(o => o.id === payTargetOrderId)) {
      payTargetOrderId = payable[0].id;
    }

    form.hidden = false;
    noteEl.hidden = true;

    if (payable.length > 1) {
      selectField.hidden = false;
      selectEl.innerHTML = payable.map(o => {
        const amt = computeOrderDisplayTotal(o);
        const shortId = String(o.id || "").slice(-5).toUpperCase();
        return `<option value="${escapeHtml(o.id)}"${o.id === payTargetOrderId ? " selected" : ""}>Table ${escapeHtml(o.table)} · #${escapeHtml(shortId)} · ₹${amt}</option>`;
      }).join("");
    } else {
      selectField.hidden = true;
      selectEl.innerHTML = "";
    }

    const activeOrder = payable.find(o => o.id === payTargetOrderId) || payable[0];
    const activeAmt = computeOrderDisplayTotal(activeOrder);
    const shortId = String(activeOrder.id || "").slice(-5).toUpperCase();
    summaryEl.textContent = `Linking UTR to Table ${activeOrder.table} · Order #${shortId} · ₹${activeAmt}`;
  }

  async function handlePayUtrSubmit(e) {
    e.preventDefault();
    if (!currentUser) {
      showToast("Please sign in with Google to submit your UPI payment reference.", "error");
      return;
    }
    const payable = getPayableCustomerOrders();
    const selectEl = document.getElementById("payOrderSelect");
    const targetId = (selectEl && !document.getElementById("payOrderSelectField").hidden && selectEl.value)
      ? selectEl.value
      : (payTargetOrderId || payable[0]?.id || "");
    if (!targetId) {
      showToast("No unpaid active order found to link this UTR.", "info");
      return;
    }
    const utrInput = document.getElementById("payUtrInput");
    const cleanUtr = String(utrInput?.value || "").replace(/\D+/g, "").slice(0, 12);
    if (!isValidUtrFormat(cleanUtr)) {
      showToast("Please enter the exact 12-digit numeric UTR / UPI Ref No.", "error");
      if (utrInput) utrInput.focus();
      return;
    }
    const submitBtn = document.getElementById("submitUtrClaimBtn");
    submitBtn.disabled = true;
    submitBtn.textContent = "Submitting UTR...";
    try {
      await claimOrderUpiPayment(targetId, cleanUtr);
      if (utrInput) utrInput.value = "";
      closePayModal({ skipHistoryPop: true });
      showToast(
        `UTR ••••${cleanUtr.slice(-4)} sent! Waiting for owner to confirm Paid via UPI.`,
        "success",
        "My Orders",
        () => openMyOrdersModal()
      );
      openMyOrdersModal();
    } catch (err) {
      console.error(err);
      showToast(err?.message || "Could not submit UTR — check the order is still unpaid and active.", "error");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "I've Paid · Submit UTR";
    }
  }

  function openPayModal(presetAmount = null, targetOrderOrId = null) {
    const rest = getActiveRestaurant();
    if (rest.isEmpty) {
      showToast("Please scan a restaurant QR code first.", "info");
      return;
    }
    const targetOrderObj = targetOrderOrId && typeof targetOrderOrId === "object"
      ? targetOrderOrId
      : (targetOrderOrId ? customerOrders.find(o => o.id === targetOrderOrId) || null : null);
    const resolvedTargetOrderId = targetOrderObj ? targetOrderObj.id : (typeof targetOrderOrId === "string" ? targetOrderOrId : null);
    payTargetOrderId = resolvedTargetOrderId || null;
    const upi = getActiveUpiDetails();
    document.getElementById("payModalRestName").textContent = upi.restName;

    const configuredWrap = document.getElementById("payConfiguredWrap");
    const missingWrap = document.getElementById("payMissingWrap");
    const ownerSetupBtn = document.getElementById("ownerSetupUpiBtn");

    const linkedOrder = targetOrderObj || customerOrders.find(o => o.restaurantId === rest.id && o.status !== "cancelled" && !isOrderPaid(o)) || null;
    activePayOrder = linkedOrder;

    const rzpPayNote = document.getElementById("payRazorpayStatusNote");
    if (rzpPayNote) rzpPayNote.hidden = true;

    const copyBtn = document.getElementById("copyUpiIdBtn");
    const isOwnerView = isCurrentUserOwner(rest.id);
    if (upi.upiId) {
      configuredWrap.hidden = false;
      missingWrap.hidden = true;
      document.getElementById("payUpiIdText").textContent = isOwnerView ? upi.upiId : upi.maskedUpiId;
      document.getElementById("payPayeeNameText").textContent = isOwnerView
        ? `Payee: ${upi.payeeName}`
        : `Pay to: ${upi.restName}`;
      if (copyBtn) copyBtn.hidden = !isOwnerView;
      const utrBox = document.getElementById("payUtrClaimSection");
      if (utrBox) utrBox.hidden = false;
      renderPayUtrSection();
      const amt = presetAmount !== null ? Number(presetAmount) : getSuggestedPayAmount(payTargetOrderId);
      document.getElementById("payAmountInput").value = amt > 0 ? String(Math.round(amt * 100) / 100) : "";
      const utrInput = document.getElementById("payUtrInput");
      if (utrInput) utrInput.value = "";
      renderPayModalQr();
    } else {
      configuredWrap.hidden = true;
      missingWrap.hidden = false;
      if (copyBtn) copyBtn.hidden = true;
      document.getElementById("payUpiQrBox").innerHTML = "";
      document.getElementById("payUpiIdText").textContent = "";
      ownerSetupBtn.hidden = !isOwnerView;
    }

    if (linkedOrder && !isOrderPaid(linkedOrder) && linkedOrder.status !== "cancelled") {
      attachRazorpayQrToSurface({
        order: linkedOrder,
        qrBox: document.getElementById("payUpiQrBox"),
        qrSize: 184,
        captionEl: document.getElementById("payPayeeNameText"),
        deepLinkEl: document.getElementById("payUpiDeepLink"),
        statusNoteEl: rzpPayNote,
        surface: "pay",
        onReady: (data) => {
          configuredWrap.hidden = false;
          missingWrap.hidden = true;
          if (!upi.upiId) {
            document.getElementById("payUpiIdText").textContent = "Razorpay Verified UPI QR";
          }
          if (data.amountInr) {
            document.getElementById("payAmountInput").value = String(data.amountInr);
          }
        }
      });
    } else {
      stopPayRazorpayPolling();
    }

    const modal = document.getElementById("payModal");
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    syncBodyModalLock();
    pushModalHistory("payModal");
  }

  function closePayModal(opts) {
    stopPayRazorpayPolling();
    activePayOrder = null;
    payTargetOrderId = null;
    const modal = document.getElementById("payModal");
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    syncBodyModalLock();
    popModalHistoryIfTop("payModal", opts);
  }

  function renderEditUpiPreview() {
    const wrap = document.getElementById("editRestUpiPreview");
    const box = document.getElementById("editRestUpiQrBox");
    const text = document.getElementById("editRestUpiPreviewText");
    if (!wrap || !box || !text) return;
    const rawId = document.getElementById("editRestUpiId").value.trim();
    const rawPayee = sanitizeUpiPayeeLocal(document.getElementById("editRestUpiName").value || document.getElementById("editRestNameInput").value || "DineFlow");
    if (!rawId) {
      wrap.hidden = true;
      box.innerHTML = "";
      return;
    }
    wrap.hidden = false;
    if (!isValidUpiIdFormat(rawId)) {
      box.innerHTML = `<span style="color:#b91c1c;font-size:10px;text-align:center;">Invalid UPI</span>`;
      text.textContent = "Enter format like yourname@okaxis or 9876543210@ybl";
      return;
    }
    const uri = buildUpiUri({ upiId: rawId, payeeName: rawPayee, amount: 0, note: `${rawPayee} Bill` });
    renderUpiQrInto(box, uri, 84);
    text.textContent = `Live preview for ${rawPayee} (${rawId})`;
  }

  /* ==================== AUTO-GENERATED BILL (DUAL QR) ==================== */

  let activeBillOrder = null;

  function parseBillRateIds(raw) {
    const out = new Set();
    if (!raw) return out;
    const parts = String(raw).split(",");
    for (let i = 0; i < parts.length && out.size < 100; i++) {
      const id = parts[i].trim();
      if (BILL_RATE_ID_RE.test(id)) out.add(id);
    }
    return out;
  }

  function extractValidBillDishIds(items) {
    const seen = new Set();
    const out = [];
    if (!Array.isArray(items)) return out;
    for (let i = 0; i < items.length && out.length < 100; i++) {
      const id = String(items[i]?.dishId || "").trim();
      if (BILL_RATE_ID_RE.test(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function applyBillRateParamsFromSearch(searchParams) {
    if (!searchParams) return false;
    const rawIds = searchParams.get("rateItems") || "";
    const parsedIds = parseBillRateIds(rawIds);
    const rawBill = (searchParams.get("bill") || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 16);
    if (parsedIds.size > 0) {
      billRateDishIds = parsedIds;
      billRateRef = rawBill;
      showFullMenuOverride = false;
      return true;
    }
    return false;
  }

  function buildRatingLinkForBill(restId, table, items = [], billNo = "") {
    const url = new URL(window.location.origin + window.location.pathname);
    if (restId) url.searchParams.set("restaurant", restId);
    if (table) url.searchParams.set("table", table);
    const cleanBill = String(billNo || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 16);
    if (cleanBill) url.searchParams.set("bill", cleanBill);
    const baseQuery = url.searchParams.toString();
    const validIds = extractValidBillDishIds(items);
    if (validIds.length > 0) {
      // Keep raw commas (RFC 3986 sub-delim) so QR codes stay less dense on mobile cameras
      const candidate = `${url.origin}${url.pathname}?${baseQuery}${baseQuery ? "&" : ""}rateItems=${validIds.join(",")}#rate`;
      if (candidate.length <= BILL_RATE_MAX_URL_LEN) {
        return candidate;
      }
    }
    url.hash = "rate";
    return url.href;
  }

  function formatBillDateTime(ms) {
    const d = new Date(ms || Date.now());
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function computeBillData(order) {
    const rest = getActiveRestaurant();
    const foodMap = new Map((rest.foods || []).map(f => [f.id, f]));
    const items = Array.isArray(order?.items) ? order.items : [];
    let verifiedTotal = 0;
    let totalQty = 0;
    let hasUnverified = false;
    const lines = items.map(it => {
      const qty = Math.max(1, Number(it.qty) || 1);
      totalQty += qty;
      const dish = foodMap.get(it.dishId);
      if (dish) {
        const rate = Number(dish.price) || 0;
        const amount = Math.round(rate * qty * 100) / 100;
        verifiedTotal += amount;
        return {
          name: dish.name,
          qty,
          rate,
          amount,
          unlisted: dish.isPublic === false,
          unverified: false
        };
      }
      hasUnverified = true;
      return {
        name: it.name || "Item",
        qty,
        rate: null,
        amount: null,
        unlisted: false,
        unverified: true
      };
    });
    const countMismatch = Boolean(
      order?.hasSubItems
      && Number.isFinite(Number(order.itemCount))
      && lines.length !== Number(order.itemCount)
    );
    return {
      lines,
      dishCount: lines.length,
      totalQty,
      verifiedTotal: Math.round(verifiedTotal * 100) / 100,
      hasUnverified,
      countMismatch
    };
  }

  function openBillModal(order) {
    if (!order) return;
    if (!isCurrentUserOwner(order.restaurantId)) {
      showToast("Bills can only be generated from the restaurant owner account.", "info");
      return;
    }
    activeBillOrder = order;
    const rest = getActiveRestaurant();
    const upi = getActiveUpiDetails(order.restaurantId || rest.id);
    const bill = computeBillData(order);
    const shortBillNo = String(order.id || "BILL").slice(-6).toUpperCase();

    document.getElementById("billRestName").textContent = upi.restName || rest.name || "DineFlow";
    const metaParts = [
      `Bill #${shortBillNo}`,
      order.table ? `Table ${order.table}` : "",
      order.customerName || "",
      formatBillDateTime(order.createdAt)
    ].filter(Boolean);
    document.getElementById("billMetaLine").textContent = metaParts.join(" · ");

    const statusPill = document.getElementById("billStatusPill");
    statusPill.className = `order-status-pill is-${order.status || "pending"}`;
    statusPill.textContent = orderStatusLabel(order.status);

    const paid = isOrderPaid(order);
    const claimed = isOrderClaimed(order);
    const payStatus = normalizePaymentStatus(order);
    const payMethodLabel = formatPaymentMethodLabel(order.paymentMethod);
    const payBadge = document.getElementById("billPaymentBadge");
    if (payBadge) {
      if (order.status === "cancelled" && !paid && !claimed) {
        payBadge.hidden = true;
      } else {
        payBadge.hidden = false;
        payBadge.className = `pay-status-pill is-${payStatus}`;
        payBadge.textContent = formatPaymentBadgeText(order);
      }
    }
    const payMeta = document.getElementById("billPaymentMeta");
    if (payMeta) {
      if (paid && order.upiRef) {
        const paidTime = order.paidAt ? ` · ${formatBillDateTime(order.paidAt)}` : "";
        payMeta.hidden = false;
        payMeta.textContent = `Verified ${payMethodLabel} · UTR ${formatUtrDisplay(order.upiRef)}${paidTime}`;
      } else if (claimed && order.upiRef) {
        payMeta.hidden = false;
        payMeta.textContent = `UPI Claimed · UTR ${formatUtrDisplay(order.upiRef)} (awaiting owner check)`;
      } else {
        payMeta.hidden = true;
        payMeta.textContent = "";
      }
    }
    const paidStamp = document.getElementById("billPaidStamp");
    if (paidStamp) {
      paidStamp.hidden = !paid;
      if (paid) {
        const paidTime = order.paidAt ? ` · ${formatBillDateTime(order.paidAt)}` : "";
        paidStamp.textContent = `✓ PAYMENT DONE (${payMethodLabel.toUpperCase()})${paidTime}`;
      }
    }
    const markBox = document.getElementById("billPayMarkBox");
    const unpaidControls = document.getElementById("billPayUnpaidControls");
    const paidControls = document.getElementById("billPayPaidControls");
    const paidText = document.getElementById("billPayPaidText");
    if (markBox && unpaidControls && paidControls) {
      if (order.status === "cancelled" && !paid) {
        markBox.hidden = true;
      } else {
        markBox.hidden = false;
        unpaidControls.hidden = paid;
        paidControls.hidden = !paid;
        if (paid && paidText) {
          const paidTime = order.paidAt ? ` · ${formatBillDateTime(order.paidAt)}` : "";
          const refPart = order.upiRef ? ` · UTR ${formatUtrDisplay(order.upiRef)}` : "";
          paidText.textContent = `✓ Payment Done via ${payMethodLabel}${refPart}${paidTime}`;
        }
      }
    }

    const tbody = document.getElementById("billItemsBody");
    if (!bill.lines.length) {
      tbody.innerHTML = `<tr><td colspan="3" style="text-align:center;color:#6b7280;padding:12px;">Loading bill items…</td></tr>`;
    } else {
      tbody.innerHTML = bill.lines.map(line => {
        const badge = line.unverified
          ? `<em>unverified — check price</em>`
          : line.unlisted
            ? `<em>unlisted item</em>`
            : "";
        return `
          <tr>
            <td>${escapeHtml(line.name)}${badge}</td>
            <td class="num">${line.qty}</td>
            <td class="num">${line.amount !== null ? `₹${line.amount}` : "?"}</td>
          </tr>`;
      }).join("");
    }

    const unvNote = document.getElementById("billUnverifiedNote");
    if (bill.hasUnverified || bill.countMismatch) {
      unvNote.hidden = false;
      unvNote.textContent = bill.countMismatch
        ? `Item count mismatch (loaded ${bill.lines.length}, expected ${order.itemCount}) — verify final bill with staff.`
        : "Some items are not on the current public menu — please confirm final total with staff.";
    } else {
      unvNote.hidden = true;
    }

    document.getElementById("billItemSummary").textContent =
      `Grand Total (${bill.dishCount} dish${bill.dishCount === 1 ? "" : "es"}, ${bill.totalQty} qty)`;
    document.getElementById("billGrandTotal").textContent = bill.hasUnverified
      ? `₹${bill.verifiedTotal}+`
      : `₹${bill.verifiedTotal}`;

    const noteBox = document.getElementById("billNoteBox");
    if (order.note) {
      noteBox.hidden = false;
      noteBox.textContent = `Cooking Note: ${order.note}`;
    } else {
      noteBox.hidden = true;
    }

    // 1. Food Rating QR (scoped to the dishes on this bill)
    const billDishCount = extractValidBillDishIds(order.items || []).length;
    const ratingUrl = buildRatingLinkForBill(order.restaurantId || rest.id, order.table, order.items || [], shortBillNo);
    renderUpiQrInto(document.getElementById("billRatingQrBox"), ratingUrl, 114);
    const ratingCaptionEl = document.getElementById("billRatingQrCaption");
    if (ratingCaptionEl) {
      const hasRateItems = ratingUrl.includes("rateItems=");
      ratingCaptionEl.textContent = hasRateItems
        ? `Scan to rate the ${billDishCount} dish${billDishCount === 1 ? "" : "es"} on this bill`
        : "Scan to rate dishes & help our kitchen improve";
    }

    // 2. Payment UPI QR
    const payQrBox = document.getElementById("billPayQrBox");
    const payCaption = document.getElementById("billPayQrCaption");
    const deepLink = document.getElementById("billPayDeepLink");
    if (paid) {
      if (upi.upiId) {
        const clampedAmt = Math.min(1000000, Math.max(0, bill.verifiedTotal));
        const upiUri = buildUpiUri({
          upiId: upi.upiId,
          payeeName: upi.restName,
          amount: clampedAmt > 0 && !bill.hasUnverified ? clampedAmt : 0,
          note: `Bill ${shortBillNo} Table ${order.table || ""}`.trim()
        });
        renderUpiQrInto(payQrBox, upiUri, 114);
      } else {
        payQrBox.innerHTML = `<span style="padding:6px;text-align:center;color:#166534;font-weight:700;">Paid via ${escapeHtml(payMethodLabel)}</span>`;
      }
      payCaption.textContent = order.razorpayPaymentId
        ? `Payment Done (${payMethodLabel} · Auto-verified)`
        : `Payment Done (${payMethodLabel})`;
      deepLink.hidden = true;
      const rzpNote = document.getElementById("billRazorpayStatusNote");
      if (rzpNote) {
        if (order.razorpayPaymentId) {
          rzpNote.hidden = false;
          rzpNote.style.color = "#38C98A";
          rzpNote.textContent = `Verified Razorpay Payment ID: ${order.razorpayPaymentId}`;
        } else {
          rzpNote.hidden = true;
        }
      }
      stopBillRazorpayPolling();
    } else if (upi.upiId) {
      const clampedAmt = Math.min(1000000, Math.max(0, bill.verifiedTotal));
      const upiUri = buildUpiUri({
        upiId: upi.upiId,
        payeeName: upi.restName,
        amount: clampedAmt > 0 && !bill.hasUnverified ? clampedAmt : 0,
        note: `Bill ${shortBillNo} Table ${order.table || ""}`.trim()
      });
      renderUpiQrInto(payQrBox, upiUri, 114);
      payCaption.textContent = upi.maskedUpiId;
      deepLink.hidden = false;
      deepLink.href = upiUri;
      deepLink.textContent = clampedAmt > 0 && !bill.hasUnverified
        ? `Pay ₹${clampedAmt} in UPI App (GPay / PhonePe / Paytm)`
        : "Open UPI App (GPay / PhonePe / Paytm)";
      attachRazorpayQrToSurface({
        order,
        qrBox: payQrBox,
        qrSize: 114,
        captionEl: payCaption,
        deepLinkEl: deepLink,
        statusNoteEl: document.getElementById("billRazorpayStatusNote"),
        surface: "bill"
      });
    } else {
      payQrBox.innerHTML = `<span style="padding:6px;text-align:center;">UPI ID not added yet</span>`;
      payCaption.textContent = isCurrentUserOwner()
        ? "Add UPI ID in Edit Restaurant"
        : "Ask staff for payment details";
      deepLink.hidden = true;
      attachRazorpayQrToSurface({
        order,
        qrBox: payQrBox,
        qrSize: 114,
        captionEl: payCaption,
        deepLinkEl: deepLink,
        statusNoteEl: document.getElementById("billRazorpayStatusNote"),
        surface: "bill"
      });
    }

    const modal = document.getElementById("billModal");
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    syncBodyModalLock();
    pushModalHistory("billModal");
  }

  let activePosBill = null;

  function openPosBillModal(posBill) {
    if (!posBill) return;
    if (!isCurrentUserOwner(posBill.restaurantId)) {
      showToast("Bills can only be generated from the restaurant owner account.", "info");
      return;
    }
    stopBillRazorpayPolling();
    activeBillOrder = null;
    activePosBill = posBill;

    const rest = getActiveRestaurant();
    const restId = posBill.restaurantId || rest.id;
    const upi = getActiveUpiDetails(restId);
    const invNo = String(posBill.invoiceNumber || posBill.id || "INV").slice(-14).toUpperCase();
    const items = Array.isArray(posBill.items) ? posBill.items : [];
    const totalQty = items.reduce((s, it) => s + Math.max(1, Number(it.qty) || 1), 0);
    const grandTotal = Math.round((Number(posBill.grandTotal) || 0) * 100) / 100;
    const payMethodLabel = String(posBill.paymentMethod || "upi").toUpperCase();
    const status = String(posBill.status || "paid").toLowerCase();

    document.getElementById("billRestName").textContent = upi.restName || rest.name || "DineFlow";
    const metaParts = [
      invNo,
      posBill.table ? `Table ${posBill.table}` : "",
      posBill.customerName || "Walk-in",
      posBill.orderType ? String(posBill.orderType).replace("_", "-").toUpperCase() : ""
    ].filter(Boolean);
    document.getElementById("billMetaLine").textContent = metaParts.join(" · ");

    const statusPill = document.getElementById("billStatusPill");
    if (statusPill) {
      statusPill.className = `order-status-pill is-${status === "refunded" || status === "cancelled" ? "cancelled" : "served"}`;
      statusPill.textContent = status.toUpperCase();
    }
    const payBadge = document.getElementById("billPaymentBadge");
    if (payBadge) {
      payBadge.hidden = false;
      payBadge.className = `pay-status-pill is-${status === "paid" ? "paid" : "unpaid"}`;
      payBadge.textContent = status === "paid" ? `PAID · ${payMethodLabel}` : status.toUpperCase();
    }
    const payMeta = document.getElementById("billPaymentMeta");
    if (payMeta) { payMeta.hidden = true; payMeta.textContent = ""; }
    const paidStamp = document.getElementById("billPaidStamp");
    if (paidStamp) {
      paidStamp.hidden = status !== "paid";
      paidStamp.textContent = `✓ PAYMENT DONE (${payMethodLabel})`;
    }
    const markBox = document.getElementById("billPayMarkBox");
    if (markBox) markBox.hidden = true;

    const tbody = document.getElementById("billItemsBody");
    if (tbody) {
      tbody.innerHTML = items.map(it => {
        const qty = Math.max(1, Number(it.qty) || 1);
        const amt = Math.round((Number(it.price) || 0) * qty * 100) / 100;
        return `
          <tr>
            <td>${escapeHtml(it.name || "Dish")}</td>
            <td class="num">${qty}</td>
            <td class="num">₹${amt}</td>
          </tr>`;
      }).join("");
    }
    const unvNote = document.getElementById("billUnverifiedNote");
    if (unvNote) unvNote.hidden = true;

    document.getElementById("billItemSummary").textContent =
      `Grand Total (${items.length} dish${items.length === 1 ? "" : "es"}, ${totalQty} qty)`;
    document.getElementById("billGrandTotal").textContent = `₹${grandTotal}`;

    const noteBox = document.getElementById("billNoteBox");
    if (noteBox) {
      const sub = Number(posBill.subtotal) || 0;
      const disc = Number(posBill.discountAmount) || 0;
      const gst = Number(posBill.gstPercent) || 0;
      const cgst = Number(posBill.cgst) || 0;
      const sgst = Number(posBill.sgst) || 0;
      const parts = [`Subtotal: ₹${sub}`];
      if (disc > 0) parts.push(`Discount: -₹${disc}`);
      if (gst > 0) parts.push(`CGST (${gst / 2}%): ₹${cgst} · SGST (${gst / 2}%): ₹${sgst}`);
      noteBox.hidden = false;
      noteBox.textContent = parts.join("  |  ");
    }

    // 1. Food Rating QR (scoped to dishes on this bill + invoice Bill ID)
    const billDishCount = extractValidBillDishIds(items).length;
    const ratingUrl = buildRatingLinkForBill(restId, posBill.table || "", items, invNo);
    renderUpiQrInto(document.getElementById("billRatingQrBox"), ratingUrl, 120);
    const ratingCaptionEl = document.getElementById("billRatingQrCaption");
    if (ratingCaptionEl) {
      ratingCaptionEl.textContent = ratingUrl.includes("rateItems=")
        ? `Scan to rate the ${billDishCount} dish${billDishCount === 1 ? "" : "es"} on this bill (${invNo})`
        : `Scan to rate dishes on Bill ${invNo}`;
    }

    // 2. Payment UPI QR (exact grandTotal + owner's saved UPI ID)
    const payQrBox = document.getElementById("billPayQrBox");
    const payCaption = document.getElementById("billPayQrCaption");
    const deepLink = document.getElementById("billPayDeepLink");
    const rzpNote = document.getElementById("billRazorpayStatusNote");
    if (rzpNote) rzpNote.hidden = true;

    if (upi.upiId) {
      const clampedAmt = Math.min(1000000, Math.max(0, grandTotal));
      const upiUri = buildUpiUri({
        upiId: upi.upiId,
        payeeName: upi.restName,
        amount: clampedAmt,
        note: `Bill ${invNo} ${posBill.table ? `Table ${posBill.table}` : ""}`.trim()
      });
      renderUpiQrInto(payQrBox, upiUri, 120);
      payCaption.textContent = status === "paid"
        ? `Paid via ${payMethodLabel} · ${upi.maskedUpiId}`
        : `Scan to pay ₹${clampedAmt} · ${upi.maskedUpiId}`;
      deepLink.hidden = status === "paid";
      deepLink.href = upiUri;
      deepLink.textContent = `Pay ₹${clampedAmt} in UPI App (GPay / PhonePe / Paytm)`;
    } else {
      payQrBox.innerHTML = `<span style="padding:6px;text-align:center;">Add UPI ID in Edit Restaurant</span>`;
      payCaption.textContent = status === "paid" ? `Paid via ${payMethodLabel}` : "No UPI ID configured yet";
      deepLink.hidden = true;
    }

    const modal = document.getElementById("billModal");
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    syncBodyModalLock();
    pushModalHistory("billModal");
  }

  function closeBillModal(opts) {
    stopBillRazorpayPolling();
    activeBillOrder = null;
    activePosBill = null;
    const modal = document.getElementById("billModal");
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    syncBodyModalLock();
    popModalHistoryIfTop("billModal", opts);
  }

  function printCurrentBill(use58mm = false) {
    if (!activeBillOrder && !activePosBill) return;
    document.body.classList.add("printing-bill");
    if (use58mm === true) document.body.classList.add("print-58mm");
    window.print();
    setTimeout(() => {
      document.body.classList.remove("printing-bill", "print-58mm");
    }, 500);
  }

  async function shareCurrentBill() {
    if (activePosBill && !activeBillOrder) {
      const b = activePosBill;
      const rest = getActiveRestaurant();
      const restId = b.restaurantId || rest.id;
      const upi = getActiveUpiDetails(restId);
      const invNo = String(b.invoiceNumber || b.id || "INV").slice(-14).toUpperCase();
      const ratingUrl = buildRatingLinkForBill(restId, b.table || "", b.items || [], invNo);
      const linesText = (b.items || []).map(it => {
        const qty = Math.max(1, Number(it.qty) || 1);
        return `• ${qty}× ${it.name} — ₹${Math.round((Number(it.price) || 0) * qty * 100) / 100}`;
      }).join("\n");
      const upiLine = upi.upiId ? `\nPay via UPI: ${upi.maskedUpiId}` : "";
      const shareText = `${upi.restName} — ${invNo}${b.table ? ` (Table ${b.table})` : ""}\n${linesText}\nGrand Total: ₹${b.grandTotal}\nPayment: ${String(b.status || "paid").toUpperCase()} (${String(b.paymentMethod || "upi").toUpperCase()})${upiLine}\nRate your food: ${ratingUrl}`;
      try {
        if (navigator.share) { await navigator.share({ title: `${upi.restName} ${invNo}`, text: shareText }); return; }
      } catch (err) { if (err?.name === "AbortError") return; }
      try {
        await navigator.clipboard.writeText(shareText);
        showToast("Bill copied — paste to WhatsApp or SMS!", "success");
      } catch (_) {
        showToast("Could not share automatically — tap Print / Save PDF.", "info");
      }
      return;
    }
    if (!activeBillOrder) return;
    const order = activeBillOrder;
    const rest = getActiveRestaurant();
    const upi = getActiveUpiDetails(order.restaurantId || rest.id);
    const bill = computeBillData(order);
    const shortBillNo = String(order.id || "BILL").slice(-6).toUpperCase();
    const ratingUrl = buildRatingLinkForBill(order.restaurantId || rest.id, order.table, order.items || [], shortBillNo);

    const linesText = bill.lines
      .map(l => `• ${l.qty}× ${l.name} — ${l.amount !== null ? `₹${l.amount}` : "?"}`)
      .join("\n");
    const paid = isOrderPaid(order);
    const claimed = isOrderClaimed(order);
    const payLine = paid
      ? `\nPayment: PAID (${formatPaymentMethodLabel(order.paymentMethod)}${order.upiRef ? ` · UTR ${maskUpiRef(order.upiRef)}` : ""})`
      : claimed
        ? `\nPayment: UPI Claimed${order.upiRef ? ` (UTR ${maskUpiRef(order.upiRef)}, awaiting check)` : ""}`
        : `\nPayment: Pending`;
    const upiLine = !paid && upi.upiId ? `\nPay via UPI: ${upi.maskedUpiId}` : "";
    const shareText = `${upi.restName} — Bill #${shortBillNo}${order.table ? ` (Table ${order.table})` : ""}\n${linesText}\nTotal: ₹${bill.verifiedTotal}${bill.hasUnverified ? "+" : ""}${payLine}${upiLine}\nRate your food: ${ratingUrl}`;

    try {
      if (navigator.share) {
        await navigator.share({ title: `${upi.restName} Bill #${shortBillNo}`, text: shareText });
        return;
      }
    } catch (err) {
      if (err?.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(shareText);
      showToast("Bill copied — paste to WhatsApp or SMS!", "success");
    } catch (_) {
      showToast("Could not share automatically — tap Print / Save PDF.", "info");
    }
  }

  function renderMyOrdersList() {
    const el = document.getElementById("myOrdersList");
    const payRow = document.getElementById("myOrdersPayRow");
    if (!el) return;
    const upi = getActiveUpiDetails();
    if (payRow) {
      const payable = getPayableCustomerOrders();
      const suggested = getSuggestedPayAmount();
      if (upi.upiId && payable.length > 0) {
        payRow.hidden = false;
        document.getElementById("myOrdersPayLabel").textContent = suggested > 0 ? `Pay ₹${Math.round(suggested * 100) / 100} via UPI` : "Pay Bill via UPI";
        document.getElementById("myOrdersPaySub").textContent = `${upi.restName} · ${upi.maskedUpiId} · Submit UTR after paying`;
      } else {
        payRow.hidden = true;
      }
    }
    if (!currentUser) {
      el.innerHTML = `<div class="empty-state"><strong>Sign in to track orders</strong>Place an order from your table using Google Sign-In to see live kitchen status updates.</div>`;
      return;
    }
    if (!customerOrders.length) {
      el.innerHTML = `<div class="empty-state"><strong>No orders yet</strong>Add dishes using "+ Add" on the menu to order from your table.</div>`;
      return;
    }
    const rest = getActiveRestaurant();
    const foodMap = new Map((rest.foods || []).map(f => [f.id, f]));
    el.innerHTML = customerOrders.map(o => {
      const items = Array.isArray(o.items) ? o.items : [];
      let hasUnverified = false;
      const renderedItems = items.map(it => {
        const qty = Number(it.qty) || 1;
        const dish = foodMap.get(it.dishId);
        if (!dish) {
          hasUnverified = true;
          return `<li><span><strong>${qty}×</strong> ${escapeHtml(it.name)} <em style="color:var(--warn);font-size:11px;">(removed/unverified)</em></span><span>₹${(Number(it.price) || 0) * qty}</span></li>`;
        }
        return `<li><span><strong>${qty}×</strong> ${escapeHtml(dish.name)}</span><span>₹${(Number(dish.price) || 0) * qty}</span></li>`;
      }).join("");
      const computedTotal = items.reduce((s, it) => {
        const dish = foodMap.get(it.dishId);
        const unit = dish ? (Number(dish.price) || 0) : (Number(it.price) || 0);
        return s + unit * (Number(it.qty) || 1);
      }, 0);
      const paid = isOrderPaid(o);
      const claimed = isOrderClaimed(o);
      const payStatus = normalizePaymentStatus(o);
      const payBadgeHtml = o.status === "cancelled" && !paid && !claimed
        ? ""
        : `<span class="pay-status-pill is-${payStatus}">${escapeHtml(formatPaymentBadgeText(o))}</span>`;
      let paymentStrip = "";
      if (claimed) {
        paymentStrip = `<div class="utr-verify-strip is-customer"><span class="utr-verify-note">UPI claim sent${o.upiRef ? ` · UTR <strong>${escapeHtml(maskUpiRef(o.upiRef))}</strong>` : ""} · Waiting for restaurant to confirm Payment Done.</span></div>`;
      } else if (paid) {
        const paidTime = o.paidAt ? ` · ${escapeHtml(formatBillDateTime(o.paidAt))}` : "";
        const refPart = o.upiRef ? ` · UTR ${escapeHtml(maskUpiRef(o.upiRef))}` : "";
        paymentStrip = `<div class="utr-paid-strip">✓ Payment Done via ${escapeHtml(formatPaymentMethodLabel(o.paymentMethod))}${refPart}${paidTime}</div>`;
      }
      const canClaim = o.status !== "cancelled" && payStatus === "unpaid" && Boolean(upi.upiId);
      const canCancel = o.status === "pending" && payStatus === "unpaid";
      const footerActions = `${canClaim ? `<button type="button" class="btn btn-sm btn-primary" data-claim-upi-order="${escapeHtml(o.id)}">Pay &amp; Submit UTR</button>` : ""}${canCancel ? `<button type="button" class="btn-danger-ghost" data-cancel-order="${escapeHtml(o.id)}">Cancel Order</button>` : ""}`;
      return `
        <article class="order-card is-${escapeHtml(o.status || "pending")}">
          <div class="order-card-head">
            <div>
              <span class="order-table-badge">Table ${escapeHtml(o.table)}</span>
              <div class="order-card-sub">${escapeHtml(formatRelativeTime(o.createdAt))}</div>
            </div>
            <div class="order-head-badges">
              <span class="order-status-pill is-${escapeHtml(o.status || "pending")}">${escapeHtml(orderStatusLabel(o.status))}</span>
              ${payBadgeHtml}
            </div>
          </div>
          <ul class="order-items-ul">${renderedItems}</ul>
          ${paymentStrip}
          ${hasUnverified ? `<div class="order-note-box">Some items are no longer on the current menu — confirm total with staff.</div>` : ""}
          ${o.note ? `<div class="order-note-box">Note: ${escapeHtml(o.note)}</div>` : ""}
          <div class="order-card-foot">
            <span class="order-card-total">Total: ₹${computedTotal}</span>
            <div class="order-card-actions">${o.status !== "cancelled" && payStatus === "unpaid" ? `<button type="button" class="btn btn-sm btn-primary" data-pay-order-qr="${escapeHtml(o.id)}">${upi.upiId ? "Pay Order QR / UTR" : "Pay Order QR"}</button>` : ""}${canCancel ? `<button type="button" class="btn-danger-ghost" data-cancel-order="${escapeHtml(o.id)}">Cancel Order</button>` : ""}</div>
          </div>
        </article>`;
    }).join("");
  }

  function renderOrdersView() {
    const container = document.getElementById("ordersList");
    const activeCountEl = document.getElementById("ordersActiveCount");
    if (!container) return;

    const rest = getActiveRestaurant();
    const foodMap = new Map((rest.foods || []).map(f => [f.id, f]));
    const activeOrders = ownerOrders.filter(
      o => o.status === "pending" || o.status === "preparing" || o.status === "ready" || isOrderClaimed(o)
    );
    if (activeCountEl) activeCountEl.textContent = String(activeOrders.length);
    syncRmsBridge();

    const utrCounts = new Map();
    ownerOrders.forEach(o => {
      const ref = String(o.upiRef || "").trim();
      if (ref && (isOrderClaimed(o) || isOrderPaid(o))) {
        utrCounts.set(ref, (utrCounts.get(ref) || 0) + 1);
      }
    });

    let list = [...ownerOrders];
    if (orderFilter === "active") {
      list = activeOrders;
    } else if (orderFilter === "done") {
      list = list.filter(o => (o.status === "served" || o.status === "cancelled") && !isOrderClaimed(o));
    } else if (orderFilter === "unpaid") {
      list = list.filter(o => o.status !== "cancelled" && !isOrderPaid(o));
    } else if (orderFilter === "paid") {
      list = list.filter(o => isOrderPaid(o));
    } else {
      list = list.filter(o => o.status === orderFilter);
    }

    document.querySelectorAll("[data-order-filter]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.orderFilter === orderFilter);
    });

    if (!list.length) {
      container.innerHTML = `<div class="empty-state"><strong>No ${escapeHtml(orderFilter === "active" ? "active" : orderFilter)} orders</strong>When diners order from their table using your QR code, orders appear here instantly.</div>`;
      return;
    }

    container.innerHTML = list.map(o => {
      const items = Array.isArray(o.items) ? o.items : [];
      // Recompute item names & totals from authoritative menu dishes to prevent spoofed order tickets
      let hasUnverified = false;
      let verifiedTotal = 0;
      const itemsHtml = items.map(it => {
        const qty = Number(it.qty) || 1;
        const dish = foodMap.get(it.dishId);
        if (dish) {
          const lineTotal = (Number(dish.price) || 0) * qty;
          verifiedTotal += lineTotal;
          const unlistedTag = dish.isPublic === false ? ` <em style="color:var(--warn);font-size:11px;">(unlisted)</em>` : "";
          return `<li><span><strong>${qty}×</strong> ${escapeHtml(dish.name)}${unlistedTag}</span><span>₹${lineTotal}</span></li>`;
        }
        hasUnverified = true;
        return `<li><span><strong>${qty}×</strong> ${escapeHtml(it.name)} <em style="color:var(--warn);font-size:11px;">(unverified — check price)</em></span><span>?</span></li>`;
      }).join("");
      const paid = isOrderPaid(o);
      const claimed = isOrderClaimed(o);
      const payStatus = normalizePaymentStatus(o);
      const payBadgeHtml = o.status === "cancelled" && !paid && !claimed
        ? ""
        : `<span class="pay-status-pill is-${payStatus}">${escapeHtml(formatPaymentBadgeText(o))}</span>`;
      let paymentBlock = "";
      if (claimed) {
        const rawRef = String(o.upiRef || "").trim();
        const refFormatted = formatUtrDisplay(rawRef);
        const isDuplicateUtr = Boolean(rawRef && (utrCounts.get(rawRef) || 0) > 1);
        const canConfirm = o.status !== "cancelled";
        paymentBlock = `
          <div class="utr-verify-strip">
            <div class="utr-verify-meta">
              <span><strong>Verify UPI Payment</strong> — check bank app / SMS</span>
              ${refFormatted ? `<code class="utr-ref-code">UTR ${escapeHtml(refFormatted)}</code>` : ""}
            </div>
            ${isDuplicateUtr ? `<div class="utr-dup-warning">Duplicate UTR detected — this reference already appears on another order. Check bank statement before confirming.</div>` : ""}
            <div class="utr-verify-actions">
              ${canConfirm ? `<button type="button" class="btn btn-sm btn-paid-confirm" data-mark-pay="${escapeHtml(o.id)}" data-pay-method="upi">Confirm Paid (UPI)</button>` : ""}
              ${rawRef ? `<button type="button" class="btn btn-sm btn-secondary" data-copy-utr="${escapeHtml(rawRef)}">Copy UTR</button>` : ""}
              <button type="button" class="btn-danger-ghost" data-reject-claim="${escapeHtml(o.id)}">Not Received</button>
            </div>
          </div>`;
      } else if (paid) {
        const refText = o.upiRef ? ` · UTR ${escapeHtml(formatUtrDisplay(o.upiRef))}` : "";
        const timeText = o.paidAt ? ` · ${escapeHtml(formatBillDateTime(o.paidAt))}` : "";
        paymentBlock = `<div class="utr-paid-strip">✓ Verified Payment Done via ${escapeHtml(formatPaymentMethodLabel(o.paymentMethod))}${refText}${timeText}</div>`;
      }
      const customerLabel = o.customerName ? ` · ${escapeHtml(o.customerName)}` : "";
      let actions = `<button type="button" class="btn btn-sm btn-secondary" data-view-bill="${escapeHtml(o.id)}">Bill</button>`;
      if (o.status !== "cancelled" && !paid && !claimed) {
        actions += `
          <button type="button" class="btn btn-sm btn-pay-done" data-mark-pay="${escapeHtml(o.id)}" data-pay-method="upi">✓ Paid UPI</button>
          <button type="button" class="btn btn-sm btn-pay-done" data-mark-pay="${escapeHtml(o.id)}" data-pay-method="cash">✓ Paid Cash</button>`;
      } else if (paid) {
        actions += `<button type="button" class="btn-danger-ghost" data-mark-unpaid="${escapeHtml(o.id)}">Mark Unpaid</button>`;
      }
      if (o.status === "pending") {
        actions += `
          <button type="button" class="btn btn-sm btn-primary" data-order-status="${escapeHtml(o.id)}" data-next-status="preparing">Accept &amp; Prepare</button>
          <button type="button" class="btn-danger-ghost" data-order-status="${escapeHtml(o.id)}" data-next-status="cancelled">Cancel</button>`;
      } else if (o.status === "preparing") {
        actions += `
          <button type="button" class="btn btn-sm btn-primary" data-order-status="${escapeHtml(o.id)}" data-next-status="ready">Mark Ready</button>
          <button type="button" class="btn-danger-ghost" data-order-status="${escapeHtml(o.id)}" data-next-status="cancelled">Cancel</button>`;
      } else if (o.status === "ready") {
        actions += `<button type="button" class="btn btn-sm btn-primary" data-order-status="${escapeHtml(o.id)}" data-next-status="served">Mark Served</button>`;
      } else {
        actions += `<button type="button" class="btn-danger-ghost" data-delete-order="${escapeHtml(o.id)}">Remove</button>`;
      }

      return `
        <article class="order-card is-${escapeHtml(o.status || "pending")}">
          <div class="order-card-head">
            <div>
              <span class="order-table-badge">Table ${escapeHtml(o.table)}</span>
              <div class="order-card-sub">${escapeHtml(formatRelativeTime(o.createdAt))}${customerLabel}</div>
            </div>
            <div class="order-head-badges">
              <span class="order-status-pill is-${escapeHtml(o.status || "pending")}">${escapeHtml(orderStatusLabel(o.status))}</span>
              ${payBadgeHtml}
            </div>
          </div>
          <ul class="order-items-ul">${itemsHtml}</ul>
          ${paymentBlock}
          ${hasUnverified ? `<div class="order-note-box">Unverified/removed dish detected — confirm item &amp; price before preparing.</div>` : ""}
          ${o.note ? `<div class="order-note-box">Note: ${escapeHtml(o.note)}</div>` : ""}
          <div class="order-card-foot">
            <span class="order-card-total">${hasUnverified ? `₹${verifiedTotal}+` : `₹${verifiedTotal}`}</span>
            <div class="order-card-actions">${actions}</div>
          </div>
        </article>`;
    }).join("");
  }

  /* =========================== QR CODE & SCANNER =========================== */

  function buildRestaurantLink(restId) {
    const url = new URL(window.location.href);
    url.searchParams.set("restaurant", restId);
    const tblEl = document.getElementById("qrTableInput");
    const tbl = tblEl ? tblEl.value.trim() : "";
    if (tbl) {
      url.searchParams.set("table", tbl);
    } else {
      url.searchParams.delete("table");
    }
    url.hash = "";
    return url.href;
  }

  function openEditRestaurantModal(restId) {
    const cloudRest = cloudRestaurants[restId];
    const localRest = state.restaurants[restId];
    const target = cloudRest || localRest;
    if (!target) return;
    if (cloudRest && (!currentUser || cloudRest.ownerId !== currentUser.uid)) {
      showToast("Only the restaurant owner can edit this restaurant.", "error");
      return;
    }
    editingRestaurantId = restId;
    draftRestCoverImage = null;
    document.getElementById("editRestId").value = restId;
    document.getElementById("editRestNameInput").value = target.name || "";
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v ?? ""; };
    setVal("editRestCuisine", cloudRest?.cuisine ?? target.cuisine ?? "");
    setVal("editRestPriceRange", cloudRest?.priceRange ?? target.priceRange ?? "");
    setVal("editRestDesc", cloudRest?.description ?? target.description ?? "");
    setVal("editRestCity", cloudRest?.city ?? target.city ?? "");
    setVal("editRestPhone", cloudRest?.phone ?? target.phone ?? "");
    setVal("editRestAddress", cloudRest?.address ?? target.address ?? "");
    const loc = cloudRest?.location ?? target.location ?? null;
    setVal("editRestLat", loc && Number.isFinite(Number(loc.lat)) ? String(loc.lat) : "");
    setVal("editRestLng", loc && Number.isFinite(Number(loc.lng)) ? String(loc.lng) : "");
    setVal("editRestMapLink", "");
    const covImg = cloudRest?.coverImage ?? target.coverImage ?? "";
    const covPrev = document.getElementById("editRestCoverPreview");
    const covClear = document.getElementById("clearRestCoverBtn");
    if (covPrev && covClear) {
      const safeCov = safeImageUrl(covImg);
      if (safeCov) {
        covPrev.src = safeCov;
        covPrev.hidden = false;
        covClear.hidden = false;
      } else {
        covPrev.src = "";
        covPrev.hidden = true;
        covClear.hidden = true;
      }
    }
    const upiIdInput = document.getElementById("editRestUpiId");
    const upiNameInput = document.getElementById("editRestUpiName");
    if (upiIdInput) upiIdInput.value = (cloudRest?.upiId ?? target.upiId ?? "");
    if (upiNameInput) upiNameInput.value = (cloudRest?.upiPayeeName ?? target.upiPayeeName ?? "");
    const isPub = cloudRest ? cloudRest.isPublic !== false : target.isPublic !== false;
    const visRadio = document.querySelector(`input[name="editRestVisibility"][value="${isPub ? "public" : "private"}"]`);
    if (visRadio) visRadio.checked = true;
    renderEditUpiPreview();
    const modal = document.getElementById("editRestaurantModal");
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    syncBodyModalLock();
    pushModalHistory("editRestaurantModal");
  }

  function closeEditRestaurantModal(opts) {
    editingRestaurantId = null;
    const modal = document.getElementById("editRestaurantModal");
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    syncBodyModalLock();
    popModalHistoryIfTop("editRestaurantModal", opts);
  }

  function openDeleteRestaurantModal(restId) {
    const cloudRest = cloudRestaurants[restId];
    const localRest = state.restaurants[restId];
    const target = cloudRest || localRest;
    if (!target) return;
    if (cloudRest && (!currentUser || cloudRest.ownerId !== currentUser.uid)) {
      showToast("Only the restaurant owner can delete this restaurant.", "error");
      return;
    }
    pendingDeleteRestId = restId;
    document.getElementById("deleteRestTargetName").textContent = target.name || restId;
    const modal = document.getElementById("deleteRestaurantModal");
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    syncBodyModalLock();
    pushModalHistory("deleteRestaurantModal");
  }

  function closeDeleteRestaurantModal(opts) {
    pendingDeleteRestId = null;
    const btn = document.getElementById("confirmDeleteRestBtn");
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Delete Restaurant";
    }
    const modal = document.getElementById("deleteRestaurantModal");
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    syncBodyModalLock();
    popModalHistoryIfTop("deleteRestaurantModal", opts);
  }

  function renderMyRestaurantsList(activeId) {
    const section = document.getElementById("myRestaurantsSection");
    const list = document.getElementById("myRestaurantsList");
    if (!section || !list) return;

    const merged = new Map();
    Object.values(state.restaurants).forEach(r => {
      const cr = cloudRestaurants[r.id];
      if (cr && (!currentUser || cr.ownerId !== currentUser.uid)) return;
      merged.set(r.id, {
        id: r.id,
        name: cr?.name || r.name,
        isPublic: cr ? cr.isPublic !== false : r.isPublic !== false,
        upiId: String(cr?.upiId ?? r.upiId ?? "").trim(),
        dishCount: Array.isArray(r.foods) ? r.foods.length : 0,
        isCloud: Boolean(cr)
      });
    });
    if (currentUser) {
      Object.values(cloudRestaurants).forEach(cr => {
        if (cr.ownerId !== currentUser.uid) return;
        const prev = merged.get(cr.id);
        merged.set(cr.id, {
          id: cr.id,
          name: cr.name,
          isPublic: cr.isPublic !== false,
          upiId: String(cr.upiId || "").trim(),
          dishCount: prev ? prev.dishCount : null,
          isCloud: true
        });
      });
    }

    const items = Array.from(merged.values()).sort((a, b) => a.name.localeCompare(b.name));
    if (!items.length) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    list.innerHTML = items.map(item => {
      const visCls = item.isPublic ? "is-public" : "is-private";
      const visText = item.isPublic ? "Public" : "Private";
      const dishMeta = item.dishCount !== null ? ` · ${item.dishCount} dish${item.dishCount === 1 ? "" : "es"}` : "";
      const activeTag = item.id === activeId ? ` · Active` : "";
      const upiPill = item.upiId ? `<span class="upi-badge-pill">UPI QR</span>` : "";
      return `
        <div class="my-rest-row ${item.id === activeId ? "is-active" : ""}">
          <div class="my-rest-info">
            <div class="my-rest-name">${escapeHtml(item.name)}</div>
            <div class="my-rest-meta">
              <span class="vis-pill ${visCls}">${visText}</span>
              ${upiPill}
              <span>${escapeHtml(item.id)}${escapeHtml(dishMeta)}${escapeHtml(activeTag)}</span>
            </div>
          </div>
          <div class="my-rest-actions">
            <button type="button" class="btn btn-sm btn-ghost" data-edit-rest="${escapeHtml(item.id)}">Edit</button>
            <button type="button" class="btn-danger-ghost" data-delete-rest="${escapeHtml(item.id)}">Delete</button>
          </div>
        </div>`;
    }).join("");
  }

  function renderQrView() {
    const rest = getActiveRestaurant();
    const isEmpty = Boolean(rest.isEmpty || !rest.id);
    const approved = hasOwnerApproval();

    const gateNotice = document.getElementById("qrOwnerGateNotice");
    const qrForm = document.getElementById("qrForm");
    if (gateNotice) gateNotice.hidden = approved;
    if (qrForm) qrForm.hidden = !approved;

    document.getElementById("restaurantName").value = isEmpty ? "" : rest.name;
    document.getElementById("restaurantId").value = isEmpty ? "" : rest.id;
    const qrUpiIdEl = document.getElementById("restaurantUpiId");
    const qrUpiNameEl = document.getElementById("restaurantUpiName");
    const cr = !isEmpty ? cloudRestaurants[rest.id] : null;
    if (qrUpiIdEl) qrUpiIdEl.value = isEmpty ? "" : (cr?.upiId ?? rest.upiId ?? "");
    if (qrUpiNameEl) qrUpiNameEl.value = isEmpty ? "" : (cr?.upiPayeeName ?? rest.upiPayeeName ?? "");
    document.getElementById("qrPreviewName").textContent = isEmpty ? "DineFlow" : rest.name;

    const savedBlock = document.getElementById("savedRestaurantsBlock");
    const savedList = document.getElementById("savedRestaurantsList");
    const restEntries = Object.values(state.restaurants);
    if (savedBlock) savedBlock.hidden = restEntries.length === 0;
    savedList.innerHTML = restEntries.map(r => {
      const countSuffix = isCurrentUserOwner(r.id) ? ` (${r.reviews.length})` : "";
      return `
      <button type="button" class="rest-chip ${r.id === rest.id ? "active" : ""}" data-switch-rest="${escapeHtml(r.id)}">
        ${escapeHtml(r.name)}${escapeHtml(countSuffix)}
      </button>`;
    }).join("");

    const qrPreviewCard = document.getElementById("qrPreviewCard");
    const qrActions = document.querySelector(".qr-actions");
    if (qrPreviewCard) qrPreviewCard.hidden = isEmpty;
    if (qrActions) qrActions.hidden = isEmpty;

    renderMyRestaurantsList(rest.id);
    if (!isEmpty) {
      generateQrFor(rest.id, rest.name, false);
    } else {
      const container = document.getElementById("qrcode");
      if (container) container.innerHTML = "";
    }
  }

  function generateQrFor(id, name, notify = true) {
    if (!id) return;
    const link = buildRestaurantLink(id);
    document.getElementById("qrPreviewName").textContent = name;
    document.getElementById("qrLinkDisplay").textContent = link;

    const container = document.getElementById("qrcode");
    const status = document.getElementById("qrStatusMsg");
    container.innerHTML = "";

    if (typeof QRCode === "undefined") {
      container.innerHTML = `<span style="color:#554f45;font-size:12.5px;padding:12px;">QR generator needs internet access for the QRCode library. You can still copy the share link below.</span>`;
      if (notify) {
        status.className = "inline-status error";
        status.textContent = "QR library not loaded (offline). Share link is still ready.";
      }
      return;
    }

    try {
      new QRCode(container, {
        text: link,
        width: 172,
        height: 172,
        colorDark: "#171410",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.H
      });
      if (notify) {
        status.className = "inline-status ok";
        status.textContent = `QR code ready for ${name}.`;
      }
    } catch (err) {
      status.className = "inline-status error";
      status.textContent = "Could not render QR code. Please check Restaurant ID.";
    }
  }

  function switchOrCreateRestaurant(id, optionalName = "", blankMenu = true) {
    const cleanId = slugify(id);
    if (!cleanId) return;
    const isSwitchingRest = state.activeRestaurantId !== cleanId;
    if (isSwitchingRest) {
      cart.clear();
      ownerOrders = [];
      customerOrders = [];
      billRateDishIds = new Set();
      billRateRef = "";
      showFullMenuOverride = false;
    }
    if (!state.restaurants[cleanId]) {
      state.restaurants[cleanId] = {
        id: cleanId,
        name: optionalName || cleanId.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()),
        isDemoSeeded: false,
        foods: blankMenu ? [] : DEFAULT_MENU.map(f => ({ ...f })),
        reviews: [],
        statuses: {}
      };
    } else if (optionalName) {
      state.restaurants[cleanId].name = optionalName;
    }
    state.activeRestaurantId = cleanId;
    activeTagFilter = "";
    saveState();

    // Reflect active restaurant in URL without full reload
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("restaurant", cleanId);
    if (isSwitchingRest) {
      nextUrl.searchParams.delete("bill");
      nextUrl.searchParams.delete("rateItems");
    }
    window.history.replaceState({}, "", nextUrl.href);

    renderHeaderAndBadges();
    renderCategories();
    renderMenu();
    if (activeView === "insights") renderInsights();
    if (activeView === "menu") renderMenuManager();
    if (activeView === "qr") renderQrView();
  }

  function parseScannedRestaurantId(decodedText) {
    const text = String(decodedText || "").trim();
    if (!text) return "";
    try {
      const parsed = new URL(text);
      const paramId = parsed.searchParams.get("restaurant");
      if (paramId) return slugify(paramId);
    } catch (_) {
      // Not a URL — treat plain text as restaurant ID slug
    }
    if (/^[a-zA-Z0-9_-]{2,40}$/.test(text)) return slugify(text);
    return "";
  }

  async function startQrScanner() {
    const status = document.getElementById("scannerStatusMsg");
    if (scannerRunning) return;

    if (typeof Html5Qrcode === "undefined") {
      status.className = "inline-status error";
      status.textContent = "QR scanner library not loaded (needs internet). Use manual ID below.";
      return;
    }

    scanner = new Html5Qrcode("reader");
    try {
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        async decodedText => {
          await stopQrScanner();
          const detectedId = parseScannedRestaurantId(decodedText);
          if (!detectedId) {
            status.className = "inline-status error";
            status.textContent = "QR code does not contain a valid DineFlow ID.";
            return;
          }
          let parsedScanUrl = null;
          try {
            parsedScanUrl = new URL(String(decodedText || "").trim());
          } catch (_) {}
          switchOrCreateRestaurant(detectedId);
          qrCustomerLocked = true;
          applyAppModeUi();
          if (parsedScanUrl) {
            const scannedTbl = (parsedScanUrl.searchParams.get("table") || "").trim().slice(0, 12);
            if (scannedTbl) {
              qrTableParam = scannedTbl;
              state.reviewerPrefs = { ...(state.reviewerPrefs || {}), table: scannedTbl };
              saveState();
            }
            const hasBillItems = applyBillRateParamsFromSearch(parsedScanUrl.searchParams);
            if (!hasBillItems) {
              billRateDishIds = new Set();
              billRateRef = "";
              showFullMenuOverride = false;
            }
          } else {
            billRateDishIds = new Set();
            billRateRef = "";
            showFullMenuOverride = false;
          }
          renderMenu();
          attachActiveCloudListener();
          renderCloudStrip();
          status.className = "inline-status ok";
          status.textContent = `Switched to restaurant: ${detectedId}`;
          showToast(`Loaded menu for "${getActiveRestaurant().name}".`, "success");
          switchView("rate");
        }
      );
      scannerRunning = true;
      document.getElementById("startScanner").disabled = true;
      document.getElementById("stopScanner").disabled = false;
      status.className = "inline-status";
      status.textContent = "Camera active — point at a DineFlow QR code.";
    } catch (err) {
      scanner = null;
      status.className = "inline-status error";
      status.textContent = "Camera access unavailable or denied. Use HTTPS or enter a Restaurant ID manually.";
    }
  }

  async function stopQrScanner() {
    const status = document.getElementById("scannerStatusMsg");
    if (scanner && scannerRunning) {
      try {
        await scanner.stop();
        scanner.clear();
      } catch (_) {}
      scannerRunning = false;
      scanner = null;
      document.getElementById("startScanner").disabled = false;
      document.getElementById("stopScanner").disabled = true;
      status.className = "inline-status";
      status.textContent = "Scanner stopped.";
    }
  }

  /* =========================== FOOD NUTRITION ANALYZER =========================== */

  const NUT_ALLERGEN_LIST = ["Milk", "Eggs", "Peanuts", "Tree Nuts", "Soy", "Gluten", "Fish", "Shellfish", "Sesame"];
  const NUT_WARNING_LABELS = {
    "high-sugar": "⚠ High Sugar",
    "high-sodium": "⚠ High Sodium",
    "high-saturated-fat": "⚠ High Saturated Fat"
  };

  function getDishByIdAny(dishId) {
    const rest = getActiveRestaurant();
    return (rest.foods || []).find(f => f.id === dishId)
      || allPublicDishesList.find(f => f.id === dishId)
      || null;
  }

  function parseOwnerRecipeText(raw) {
    if (!raw) return [];
    const tokens = String(raw).split(/[\n,;]+/).map(s => s.trim()).filter(Boolean);
    const out = [];
    for (const tok of tokens.slice(0, 30)) {
      const m = tok.match(/^(.+?)\s*[-–:]?\s*(\d+(?:\.\d+)?)\s*(ml|l|g|kg|tbsp|tsp|cup|oz|pcs)?$/i);
      if (m) {
        out.push({
          name: m[1].trim().slice(0, 60),
          quantity: Number(m[2]) || 0,
          unit: (m[3] || "g").toLowerCase()
        });
      } else {
        out.push({ name: tok.slice(0, 60), quantity: 100, unit: "g" });
      }
    }
    return out.filter(i => i.name && i.quantity > 0);
  }

  function buildDishNutritionChipHtml(food) {
    const nut = restaurantNutrition[food.id];
    if (nutritionInFlightIds.has(food.id)) {
      return `<button type="button" class="food-nut-chip is-pending" data-open-nutrition="${escapeHtml(food.id)}">⏳ Analyzing…</button>`;
    }
    if (nut && nut.per100g) {
      const prefix = nut.verificationStatus === "verified" ? "✓" : "≈";
      const cal = Math.round(Number(nut.per100g.calories) || 0);
      const protein = Number(nut.per100g.protein) || 0;
      return `<button type="button" class="food-nut-chip" data-open-nutrition="${escapeHtml(food.id)}" title="View full nutrition facts, allergens &amp; portion calculator">${prefix} ${cal} kcal · P ${protein}g <span aria-hidden="true">/100g</span></button>`;
    }
    return `<button type="button" class="food-nut-chip is-pending" data-open-nutrition="${escapeHtml(food.id)}">Nutrition Facts</button>`;
  }

  function renderRatingNutritionStrip(food) {
    const strip = document.getElementById("ratingNutritionSummary");
    const titleEl = document.getElementById("ratingNutTitle");
    const metaEl = document.getElementById("ratingNutMeta");
    if (!strip || !titleEl || !metaEl || !food) return;
    strip.hidden = false;
    const nut = restaurantNutrition[food.id];
    if (nutritionInFlightIds.has(food.id)) {
      titleEl.textContent = "Analyzing nutrition…";
      metaEl.textContent = "Detecting ingredients & calculating values.";
    } else if (nut && nut.per100g) {
      const prefix = nut.verificationStatus === "verified" ? "Verified" : (nut.verificationStatus === "owner-edited" ? "Owner recipe" : "Est.");
      const allText = Array.isArray(nut.allergens) && nut.allergens.length
        ? ` · Allergens: ${nut.allergens.slice(0, 3).join(", ")}`
        : "";
      titleEl.textContent = `${prefix}: ${Math.round(Number(nut.per100g.calories) || 0)} kcal / 100g`;
      metaEl.textContent = `Protein ${nut.per100g.protein}g · Sugar ${nut.per100g.sugar}g · Fat ${nut.per100g.fat}g${allText}`;
    } else {
      titleEl.textContent = "Nutrition & Allergens";
      metaEl.textContent = "Tap to analyze ingredients & calculate portions.";
    }
  }

  async function callNutritionAnalyzeApi(payload) {
    const resp = await fetch("/api/nutrition/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error || `Nutrition service error (${resp.status})`);
    }
    return data;
  }

  async function runNutritionAnalysisForDish(dish, rest, { recipeOverride = null, servingOverride = 0, showToasts = false } = {}) {
    if (!dish?.id || !dish?.name) return null;
    if (nutritionInFlightIds.has(dish.id)) return null; // Prevent duplicate jobs

    nutritionInFlightIds.add(dish.id);
    nutritionFailedIds.delete(dish.id);
    renderMenu();
    if (activeView === "menu") renderMenuManager();
    if (activeNutritionDishId === dish.id && isModalVisible("nutritionModal")) renderNutritionModal();

    try {
      const payload = {
        name: dish.name,
        description: dish.description || "",
        category: dish.category || "Main Course",
        diet: dish.diet === "non-veg" ? "non-veg" : "veg"
      };
      if (servingOverride > 0) payload.servingSizeGrams = servingOverride;
      if (Array.isArray(recipeOverride) && recipeOverride.length) payload.ingredients = recipeOverride;

      const analyzed = await callNutritionAnalyzeApi(payload);
      const isCloudOwner = Boolean(
        currentUser && activeCloudSynced && rest && (rest.ownerId === currentUser.uid || isPrimaryAdminUser(currentUser))
      );

      let saved = analyzed;
      if (isCloudOwner && cloudRestaurants[rest.id]) {
        saved = await saveDishNutrition(dish, cloudRestaurants[rest.id], analyzed);
      } else {
        saved = {
          ...analyzed,
          dishId: dish.id,
          restaurantId: rest?.id || "",
          updatedAt: Date.now()
        };
      }
      restaurantNutrition[dish.id] = saved;
      if (showToasts) {
        showToast(`Nutrition ready for "${dish.name}" (${saved.per100g.calories} kcal/100g).`, "success");
      }
      return saved;
    } catch (err) {
      let msg = err?.message || "Could not analyze nutrition right now.";
      try {
        const parsedErr = JSON.parse(msg);
        if (parsedErr && parsedErr.error) msg = String(parsedErr.error);
      } catch (_) {}
      nutritionFailedIds.set(dish.id, msg);
      if (showToasts) {
        showToast(`Nutrition failed for "${dish.name}" — tap Nutrition to retry.`, "error");
      }
      console.warn("Nutrition analysis failed:", dish.name, err);
      return null;
    } finally {
      nutritionInFlightIds.delete(dish.id);
      renderMenu();
      if (activeView === "menu") renderMenuManager();
      if (activeNutritionDishId === dish.id && isModalVisible("nutritionModal")) renderNutritionModal();
      if (modalDishId === dish.id && isModalVisible("ratingModal")) renderRatingNutritionStrip(dish);
    }
  }

  async function migrateMissingNutrition() {
    if (nutritionMigrationRunning) return;
    const rest = getActiveRestaurant();
    const cloudRest = cloudRestaurants[rest.id];
    const isOwner = Boolean(currentUser && activeCloudSynced && cloudRest && cloudRest.ownerId === currentUser.uid);
    if (!isOwner) {
      showToast("Sign in as the restaurant owner to save nutrition for existing dishes.", "info");
      return;
    }
    const missing = (rest.foods || []).filter(f => !restaurantNutrition[f.id]);
    const statusEl = document.getElementById("nutritionMigrationStatus");
    const btn = document.getElementById("migrateNutritionBtn");
    if (!missing.length) {
      showToast("Every dish on this menu already has nutrition info!", "success");
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.textContent = "All existing dishes already have nutrition data.";
      }
      return;
    }

    nutritionMigrationRunning = true;
    if (btn) btn.disabled = true;
    if (statusEl) statusEl.hidden = false;

    let done = 0;
    let failed = 0;
    for (const dish of missing) {
      if (statusEl) {
        statusEl.textContent = `Analyzing ${done + failed + 1} of ${missing.length}: ${dish.name}…`;
      }
      const res = await runNutritionAnalysisForDish(dish, cloudRest, { showToasts: false });
      if (res) done += 1;
      else failed += 1;
      await new Promise(r => setTimeout(r, 120));
    }

    nutritionMigrationRunning = false;
    if (btn) btn.disabled = false;
    if (statusEl) {
      statusEl.textContent = failed
        ? `Done: ${done} dishes analyzed, ${failed} failed (tap Nutrition on failed dishes to retry).`
        : `Complete! Added approximate nutrition for all ${done} existing dishes.`;
    }
    showToast(
      failed ? `Analyzed ${done} dishes (${failed} failed).` : `Added nutrition to ${done} existing dishes!`,
      failed ? "info" : "success"
    );
  }

  function openNutritionModal(dishId) {
    const dish = getDishByIdAny(dishId);
    if (!dish) return;
    activeNutritionDishId = dishId;
    activeNutritionPortion = "100g";
    const modal = document.getElementById("nutritionModal");
    if (!modal) return;
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    pushModalHistory("nutritionModal");
    syncBodyModalLock();
    renderNutritionModal();

    // If missing from live map, fetch doc directly once before falling back to live estimate
    if (!restaurantNutrition[dishId] && !nutritionInFlightIds.has(dishId)) {
      getDishNutritionDoc(dishId).then(docData => {
        if (docData) {
          restaurantNutrition[dishId] = docData;
          if (activeNutritionDishId === dishId) renderNutritionModal();
        } else if (!isCurrentUserOwner(dish.restaurantId)) {
          // Guest viewing a dish without saved nutrition yet: compute honest on-the-fly estimate via backend
          runNutritionAnalysisForDish(dish, cloudRestaurants[dish.restaurantId] || getActiveRestaurant(), { showToasts: false });
        }
      });
    }
  }

  function closeNutritionModal(opts = null) {
    const modal = document.getElementById("nutritionModal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    activeNutritionDishId = null;
    popModalHistoryIfTop("nutritionModal", opts);
    syncBodyModalLock();
  }

  function renderNutritionModal() {
    const dish = getDishByIdAny(activeNutritionDishId);
    if (!dish) return;
    const nut = restaurantNutrition[dish.id];
    const isLoading = nutritionInFlightIds.has(dish.id);
    const errMsg = nutritionFailedIds.get(dish.id) || "";
    const ownerMode = isCurrentUserOwner(dish.restaurantId || getActiveRestaurant().id);

    document.getElementById("nutritionModalTitle").textContent = dish.name;
    document.getElementById("nutritionModalMeta").textContent = `${dish.category} · Nutrition & Ingredients`;
    const dietBadge = document.getElementById("nutritionDietBadge");
    if (dietBadge) {
      dietBadge.textContent = dish.diet === "non-veg" ? "Non-Veg" : "Veg";
      dietBadge.classList.toggle("is-nonveg", dish.diet === "non-veg");
    }

    const statusBadge = document.getElementById("nutritionStatusBadge");
    if (statusBadge) {
      statusBadge.className = "nut-status-badge";
      if (isLoading) {
        statusBadge.textContent = "Analyzing…";
      } else if (nut) {
        if (nut.verificationStatus === "verified") {
          statusBadge.textContent = "✓ Kitchen Verified";
          statusBadge.classList.add("is-verified");
        } else if (nut.verificationStatus === "owner-edited") {
          statusBadge.textContent = "Owner Recipe";
          statusBadge.classList.add("is-owner-edited");
        } else {
          statusBadge.textContent = "≈ Estimated";
        }
      } else {
        statusBadge.textContent = errMsg ? "Failed" : "Not analyzed";
      }
    }

    const editBtn = document.getElementById("nutEditOwnerBtn");
    const recalcBtn = document.getElementById("nutRecalcOwnerBtn");
    if (editBtn) editBtn.hidden = !ownerMode;
    if (recalcBtn) recalcBtn.hidden = !ownerMode;

    const loadEl = document.getElementById("nutLoadingState");
    const errEl = document.getElementById("nutErrorState");
    const wrapEl = document.getElementById("nutContentWrap");

    loadEl.hidden = !isLoading;
    if (isLoading) {
      errEl.hidden = true;
      wrapEl.hidden = true;
      return;
    }

    if (!nut) {
      errEl.hidden = false;
      wrapEl.hidden = true;
      document.getElementById("nutErrorTitle").textContent = errMsg ? "Analysis failed" : "Nutrition not analyzed yet";
      document.getElementById("nutErrorMsg").textContent = errMsg || "Tap below to detect likely ingredients & calculate nutrition.";
      return;
    }

    errEl.hidden = true;
    wrapEl.hidden = false;

    const baseGrams = Math.max(10, Number(nut.servingSizeGrams) || 100);
    let targetGrams = 100;
    let portionText = "100g";
    let scaleFromServing = 100 / baseGrams;

    if (activeNutritionPortion === "1x") {
      targetGrams = baseGrams;
      portionText = `1 serving (${Math.round(baseGrams)}g)`;
      scaleFromServing = 1;
    } else if (activeNutritionPortion === "2x") {
      targetGrams = baseGrams * 2;
      portionText = `2 servings (${Math.round(baseGrams * 2)}g)`;
      scaleFromServing = 2;
    } else if (activeNutritionPortion === "custom") {
      const cVal = Math.max(10, Math.min(5000, Number(document.getElementById("nutCustomGramsInput")?.value) || 150));
      targetGrams = cVal;
      portionText = `Custom (${Math.round(cVal)}g)`;
      scaleFromServing = cVal / baseGrams;
    }

    document.querySelectorAll(".nut-portion-pill").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.portion === activeNutritionPortion);
    });
    const customWrap = document.getElementById("nutCustomQtyWrap");
    if (customWrap) customWrap.hidden = activeNutritionPortion !== "custom";

    document.getElementById("nutCurrentPortionLabel").textContent = portionText;
    document.getElementById("nutFactsSub").textContent = `for ${portionText}`;

    const base = nut.perServing || nut.per100g || {};
    const fmt1 = v => String(Math.round((Number(v) || 0) * scaleFromServing * 10) / 10);
    const fmt0 = v => String(Math.round((Number(v) || 0) * scaleFromServing));
    const approxPrefix = nut.verificationStatus === "verified" ? "" : "≈ ";

    document.getElementById("nutValCalories").textContent = `${approxPrefix}${fmt0(base.calories)}`;
    document.getElementById("nutValProtein").textContent = fmt1(base.protein);
    document.getElementById("nutValSugar").textContent = fmt1(base.sugar);
    document.getElementById("nutValFat").textContent = fmt1(base.fat);
    document.getElementById("nutValSatFat").textContent = fmt1(base.saturatedFat);
    document.getElementById("nutValCarbs").textContent = fmt1(base.carbs);
    document.getElementById("nutValFiber").textContent = fmt1(base.fiber);
    document.getElementById("nutValSodium").textContent = fmt0(base.sodium);

    const warnRow = document.getElementById("nutWarningsRow");
    const warnings = Array.isArray(nut.warnings) ? nut.warnings : [];
    if (warnings.length) {
      warnRow.hidden = false;
      warnRow.innerHTML = warnings.map(w => `<span class="nut-warning-pill">${escapeHtml(NUT_WARNING_LABELS[w] || w)}</span>`).join("");
    } else {
      warnRow.hidden = true;
      warnRow.innerHTML = "";
    }

    const allList = document.getElementById("nutAllergensList");
    const allergens = Array.isArray(nut.allergens) ? nut.allergens : [];
    const allLabel = document.getElementById("nutAllergenVerifyLabel");
    if (allLabel) allLabel.textContent = nut.allergenVerified ? "Kitchen Confirmed" : "Estimated";
    allList.innerHTML = allergens.length
      ? allergens.map(a => `<span class="nut-allergen-chip">${escapeHtml(a)}</span>`).join("")
      : `<span class="nut-allergen-chip is-none">${nut.allergenVerified ? "None reported by kitchen" : "None detected (unverified)"}</span>`;

    const allNote = document.getElementById("nutAllergenNote");
    if (allNote) {
      allNote.textContent = nut.allergenVerified
        ? "Allergen details were confirmed by the restaurant owner. Always inform staff about severe allergies."
        : "Estimated from detected ingredients only. This dish is NOT guaranteed allergen-free unless verified by the kitchen.";
    }

    document.getElementById("nutIngredientServingTag").textContent = `scaled to ${Math.round(targetGrams)}g`;
    const ingList = document.getElementById("nutIngredientsList");
    const ings = Array.isArray(nut.ingredients) ? nut.ingredients : [];
    ingList.innerHTML = ings.length
      ? ings.map(it => {
          const scaledQty = Math.round((Number(it.quantity) || 0) * scaleFromServing * 10) / 10;
          return `<li><span>${escapeHtml(it.name)}</span><span>${scaledQty} ${escapeHtml(it.unit || "g")}</span></li>`;
        }).join("")
      : `<li><span>Other ingredients</span><span>Recipe dependent</span></li>`;

    document.getElementById("nutDisclaimerText").textContent = nut.disclaimer || "Approximate estimate based on generic recipe data. Actual values depend on the recipe and portion size.";
    const updatedStr = nut.updatedAt ? new Date(nut.updatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
    document.getElementById("nutSourceMeta").textContent =
      `Source: ${nut.sourceLabel || nut.source || "reference-db"}${nut.recipeLabel ? ` · ${nut.recipeLabel}` : ""}${updatedStr ? ` · Updated ${updatedStr}` : ""}`;
  }

  function addNutIngredientRow(item = { name: "", quantity: 50, unit: "g" }) {
    const list = document.getElementById("nutEditIngredientsList");
    if (!list) return;
    if (list.children.length >= 30) {
      showToast("Maximum 30 ingredients per dish.", "info");
      return;
    }
    const row = document.createElement("div");
    row.className = "nut-ing-row";
    row.innerHTML = `
      <input type="text" class="nut-ing-name" maxlength="60" placeholder="Ingredient (e.g. Milk)" value="${escapeHtml(item.name || "")}">
      <input type="number" class="nut-ing-qty" min="0" max="5000" step="0.5" value="${escapeHtml(String(item.quantity ?? 50))}">
      <select class="nut-ing-unit">
        ${["g", "ml", "tbsp", "tsp", "cup", "oz", "pcs"].map(u => `<option value="${u}" ${(item.unit || "g") === u ? "selected" : ""}>${u}</option>`).join("")}
      </select>
      <button type="button" class="btn-danger-ghost nut-ing-del" aria-label="Remove ingredient">×</button>
    `;
    row.querySelector(".nut-ing-del").addEventListener("click", () => row.remove());
    list.appendChild(row);
  }

  function collectNutEditIngredients() {
    const rows = Array.from(document.querySelectorAll("#nutEditIngredientsList .nut-ing-row"));
    return rows.map(r => ({
      name: r.querySelector(".nut-ing-name").value.trim().slice(0, 60),
      quantity: Math.max(0, Math.min(5000, Number(r.querySelector(".nut-ing-qty").value) || 0)),
      unit: r.querySelector(".nut-ing-unit").value || "g"
    })).filter(i => i.name && i.quantity > 0);
  }

  function renderNutEditAllergensPicker() {
    const wrap = document.getElementById("nutEditAllergensPicker");
    if (!wrap) return;
    wrap.innerHTML = NUT_ALLERGEN_LIST.map(a => `
      <button type="button" class="chip-btn ${nutEditAllergens.has(a) ? "active" : ""}" data-nut-allergen="${escapeHtml(a)}">${escapeHtml(a)}</button>
    `).join("");
  }

  function populateNutEditMacros(perServing) {
    const m = perServing || {};
    document.getElementById("nutEditCal").value = String(Math.round(Number(m.calories) || 0));
    document.getElementById("nutEditProtein").value = String(Number(m.protein) || 0);
    document.getElementById("nutEditSugar").value = String(Number(m.sugar) || 0);
    document.getElementById("nutEditFat").value = String(Number(m.fat) || 0);
    document.getElementById("nutEditSatFat").value = String(Number(m.saturatedFat) || 0);
    document.getElementById("nutEditCarbs").value = String(Number(m.carbs) || 0);
    document.getElementById("nutEditFiber").value = String(Number(m.fiber) || 0);
    document.getElementById("nutEditSodium").value = String(Math.round(Number(m.sodium) || 0));
  }

  function openNutritionEditModal(dishId) {
    const dish = getDishByIdAny(dishId);
    if (!dish || !isCurrentUserOwner(dish.restaurantId || getActiveRestaurant().id)) return;
    nutEditDishId = dishId;
    const nut = restaurantNutrition[dishId] || {};
    document.getElementById("nutEditModalTitle").textContent = `Edit Nutrition · ${dish.name}`;
    document.getElementById("nutEditServingInput").value = String(Math.round(Number(nut.servingSizeGrams) || 100));
    const list = document.getElementById("nutEditIngredientsList");
    list.innerHTML = "";
    const ings = Array.isArray(nut.ingredients) && nut.ingredients.length ? nut.ingredients : [{ name: "", quantity: 100, unit: "g" }];
    ings.forEach(addNutIngredientRow);
    populateNutEditMacros(nut.perServing || {});
    nutEditAllergens = new Set(Array.isArray(nut.allergens) ? nut.allergens : []);
    renderNutEditAllergensPicker();
    document.getElementById("nutEditAllergenVerified").checked = Boolean(nut.allergenVerified);

    const modal = document.getElementById("nutritionEditModal");
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    pushModalHistory("nutritionEditModal");
    syncBodyModalLock();
  }

  function closeNutritionEditModal(opts = null) {
    const modal = document.getElementById("nutritionEditModal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    nutEditDishId = null;
    popModalHistoryIfTop("nutritionEditModal", opts);
    syncBodyModalLock();
  }

  async function handleNutritionEditSubmit(event) {
    event.preventDefault();
    const dish = getDishByIdAny(nutEditDishId);
    if (!dish) return;
    const rest = cloudRestaurants[dish.restaurantId] || getActiveRestaurant();
    const submitterMode = event.submitter?.dataset?.saveMode === "verified" ? "verified" : "owner-edited";
    const servingSizeGrams = Math.max(10, Math.min(5000, Math.round(Number(document.getElementById("nutEditServingInput").value) || 100)));
    const ingredients = collectNutEditIngredients();

    const readNum = (id, roundInt = false) => {
      const n = Math.max(0, Number(document.getElementById(id).value) || 0);
      return roundInt ? Math.round(n) : Math.round(n * 10) / 10;
    };
    const fat = readNum("nutEditFat");
    const carbs = readNum("nutEditCarbs");
    const perServing = {
      calories: readNum("nutEditCal", true),
      protein: readNum("nutEditProtein"),
      sugar: Math.min(carbs, readNum("nutEditSugar")),
      fat,
      saturatedFat: Math.min(fat, readNum("nutEditSatFat")),
      carbs,
      fiber: readNum("nutEditFiber"),
      sodium: readNum("nutEditSodium", true)
    };
    const factor = 100 / servingSizeGrams;
    const pFat = Math.min(100, Math.round(perServing.fat * factor * 10) / 10);
    const pCarbs = Math.min(100, Math.round(perServing.carbs * factor * 10) / 10);
    const per100g = {
      calories: Math.min(1000, Math.round(perServing.calories * factor)),
      protein: Math.min(100, Math.round(perServing.protein * factor * 10) / 10),
      sugar: Math.min(pCarbs, Math.round(perServing.sugar * factor * 10) / 10),
      fat: pFat,
      saturatedFat: Math.min(pFat, Math.round(perServing.saturatedFat * factor * 10) / 10),
      carbs: pCarbs,
      fiber: Math.min(100, Math.round(perServing.fiber * factor * 10) / 10),
      sodium: Math.min(40000, Math.round(perServing.sodium * factor))
    };

    const warnings = [];
    if (per100g.sugar >= 15 || perServing.sugar >= 22.5) warnings.push("high-sugar");
    if (per100g.sodium >= 400 || perServing.sodium >= 600) warnings.push("high-sodium");
    if (per100g.saturatedFat >= 5 || perServing.saturatedFat >= 6) warnings.push("high-saturated-fat");

    const allergenVerified = document.getElementById("nutEditAllergenVerified").checked;
    const payload = {
      dishId: dish.id,
      restaurantId: rest.id,
      restaurantOwnerId: dish.restaurantOwnerId || rest.ownerId,
      isPublic: Boolean(dish.isPublic),
      servingSizeGrams,
      ingredients,
      per100g,
      perServing,
      allergens: Array.from(nutEditAllergens),
      warnings,
      source: ingredients.length ? "owner-recipe" : "owner-override",
      sourceLabel: ingredients.length ? "Owner recipe & composition DB" : "Owner-entered nutrition values",
      verificationStatus: submitterMode,
      allergenVerified,
      disclaimer: submitterMode === "verified"
        ? "Nutrition and serving size verified by the restaurant owner based on this kitchen's recipe."
        : "Updated from the restaurant owner's recipe using standard food composition references.",
      recipeLabel: `${dish.name} (owner recipe)`
    };

    try {
      const saved = currentUser && activeCloudSynced && cloudRestaurants[rest.id]
        ? await saveDishNutrition(dish, cloudRestaurants[rest.id], payload)
        : { ...payload, updatedAt: Date.now() };
      restaurantNutrition[dish.id] = saved;
      closeNutritionEditModal();
      if (activeNutritionDishId === dish.id) renderNutritionModal();
      renderMenu();
      if (activeView === "menu") renderMenuManager();
      showToast(
        submitterMode === "verified" ? `Marked "${dish.name}" nutrition as Verified!` : `Saved "${dish.name}" recipe & nutrition.`,
        "success"
      );
    } catch (err) {
      console.error(err);
      showToast(err?.message || "Could not save nutrition data.", "error");
    }
  }

  /* =========================== EVENT WIRING =========================== */

  function bindEvents() {
    // View navigation
    document.addEventListener("click", event => {
      const viewBtn = event.target.closest("[data-view], [data-jump-view]");
      if (viewBtn) {
        const target = viewBtn.dataset.view || viewBtn.dataset.jumpView;
        const fromDrawer = Boolean(viewBtn.closest("#navDrawer"));
        if (fromDrawer) {
          closeNavDrawer({ skipHistoryPop: true });
          if (target) switchView(target, { replace: true });
        } else if (target) {
          switchView(target);
        }
        return;
      }

      const nutBtn = event.target.closest("[data-open-nutrition]");
      if (nutBtn) {
        event.stopPropagation();
        const did = nutBtn.dataset.openNutrition;
        if (did) openNutritionModal(did);
        return;
      }

      const catBtn = event.target.closest("[data-cat]");
      if (catBtn) {
        selectedCategory = catBtn.dataset.cat;
        renderCategories();
        renderMenu();
        return;
      }

      const dietBtn = event.target.closest("[data-diet]");
      if (dietBtn) {
        selectedDiet = dietBtn.dataset.diet;
        document.querySelectorAll("[data-diet]").forEach(b => b.classList.toggle("active", b === dietBtn));
        renderMenu();
        return;
      }

      const quickStar = event.target.closest("[data-quick-rate]");
      if (quickStar) {
        openRatingModal(quickStar.dataset.quickRate, Number(quickStar.dataset.stars));
        return;
      }

      const openRate = event.target.closest("[data-open-rate]");
      if (openRate) {
        openRatingModal(openRate.dataset.openRate, 0);
        return;
      }

      const modalStar = event.target.closest("[data-modal-star]");
      if (modalStar) {
        draftStars = Number(modalStar.dataset.modalStar);
        renderModalControls();
        return;
      }

      const aspectBtn = event.target.closest("[data-aspect]");
      if (aspectBtn) {
        const key = aspectBtn.dataset.aspect;
        const val = Number(aspectBtn.dataset.val);
        if (draftAspects[key] === val) delete draftAspects[key];
        else draftAspects[key] = val;
        renderModalControls();
        return;
      }

      const tagBtn = event.target.closest("[data-tag]");
      if (tagBtn) {
        const tag = tagBtn.dataset.tag;
        if (draftTags.has(tag)) draftTags.delete(tag);
        else draftTags.add(tag);
        renderModalControls();
        return;
      }

      const tagFilterBtn = event.target.closest("[data-filter-tag]");
      if (tagFilterBtn) {
        activeTagFilter = tagFilterBtn.dataset.filterTag;
        renderFeedbackFeed(getActiveRestaurant());
        document.getElementById("feedbackFeedSection").scrollIntoView({ behavior: "smooth" });
        return;
      }

      const actionBtn = event.target.closest("[data-action-filter]");
      if (actionBtn) {
        actionFilter = actionBtn.dataset.actionFilter;
        document.querySelectorAll("[data-action-filter]").forEach(b => b.classList.toggle("active", b === actionBtn));
        renderPriorityList(analyzeRestaurant(getActiveRestaurant()));
        return;
      }

      const statusBtn = event.target.closest("[data-set-status]");
      if (statusBtn) {
        const dishId = statusBtn.dataset.setStatus;
        const newStatus = statusBtn.dataset.status;
        const rest = getActiveRestaurant();
        const cloudRest = cloudRestaurants[rest.id];
        if (currentUser && activeCloudSynced && cloudRest) {
          if (cloudRest.ownerId !== currentUser.uid) {
            showToast("Only the restaurant owner can update dish status.", "error");
            return;
          }
          updateDishStatus(dishId, newStatus)
            .then(() => showToast(
              newStatus === "resolved" ? "Marked resolved in cloud!" : newStatus === "progress" ? "Marked in progress." : "Reopened action item.",
              "success"
            ))
            .catch(() => showToast("Could not update status in cloud.", "error"));
          return;
        }
        if (!rest.statuses) rest.statuses = {};
        rest.statuses[dishId] = newStatus;
        const dishObj = rest.foods.find(f => f.id === dishId);
        if (dishObj) {
          dishObj.status = newStatus;
          dishObj.updatedAt = Date.now();
        }
        saveState();
        renderHeaderAndBadges();
        renderInsights();
        showToast(
          newStatus === "resolved" ? "Marked resolved — nice work!" : newStatus === "progress" ? "Marked in progress." : "Reopened action item.",
          "success"
        );
        return;
      }

      const jumpReviews = event.target.closest("[data-jump-reviews]");
      if (jumpReviews) {
        document.getElementById("feedDishFilter").value = jumpReviews.dataset.jumpReviews;
        activeTagFilter = "";
        renderFeedbackFeed(getActiveRestaurant());
        document.getElementById("feedbackFeedSection").scrollIntoView({ behavior: "smooth" });
        return;
      }

      const delReview = event.target.closest("[data-delete-review]");
      if (delReview) {
        const rest = getActiveRestaurant();
        const reviewId = delReview.dataset.deleteReview;
        const targetRev = rest.reviews.find(r => r.id === reviewId);
        if (currentUser && activeCloudSynced && cloudRestaurants[rest.id]) {
          deleteReviewDoc(reviewId, targetRev?.dishId || null, targetRev?.stars || 0)
            .then(() => showToast("Review removed and dish rating updated."))
            .catch(err => {
              const msg = String(err?.message || "");
              const isPerm = msg.includes("permission-denied") || msg.includes("PERMISSION_DENIED") || !isCurrentUserOwner();
              showToast(
                isPerm
                  ? "Only the restaurant owner can delete this review."
                  : "Could not delete review right now. Please refresh and try again.",
                "error"
              );
            });
          return;
        }
        rest.reviews = rest.reviews.filter(r => r.id !== reviewId);
        saveState();
        renderHeaderAndBadges();
        renderMenu();
        renderInsights();
        showToast("Review removed.");
        return;
      }

      const editDish = event.target.closest("[data-edit-dish]");
      if (editDish) {
        const rest = getActiveRestaurant();
        const dish = rest.foods.find(f => f.id === editDish.dataset.editDish);
        if (!dish) return;
        editingDishId = dish.id;
        draftDishImageData = "";
        draftDishImageCleared = false;
        const fileInput = document.getElementById("dishImageFileInput");
        if (fileInput) fileInput.value = "";
        document.getElementById("editDishId").value = dish.id;
        document.getElementById("dishNameInput").value = dish.name;
        document.getElementById("dishCategoryInput").value = dish.category;
        document.getElementById("dishPriceInput").value = dish.price;
        document.getElementById("dishDescInput").value = dish.description || "";
        document.getElementById("dishImageInput").value = dish.image && dish.image.startsWith("https://") ? dish.image : "";
        updateDishPhotoPreview(
          dish.image || "",
          dish.image ? "Current photo — upload a new one or tap Remove" : "Auto-compressed for fast mobile loading"
        );
        const radio = document.querySelector(`input[name="dishDiet"][value="${dish.diet}"]`);
        if (radio) radio.checked = true;
        document.getElementById("dishFormTitle").textContent = `Edit: ${dish.name}`;
        document.getElementById("dishSubmitBtn").textContent = "Save Changes";
        document.getElementById("cancelEditDishBtn").hidden = false;
        document.getElementById("dishNameInput").focus();
        return;
      }

      const delDish = event.target.closest("[data-delete-dish]");
      if (delDish) {
        const rest = getActiveRestaurant();
        const id = delDish.dataset.deleteDish;
        const dish = rest.foods.find(f => f.id === id);
        const cloudRest = cloudRestaurants[rest.id];
        if (currentUser && activeCloudSynced && cloudRest) {
          if (cloudRest.ownerId !== currentUser.uid) {
            showToast("Only the restaurant owner can delete menu items.", "error");
            return;
          }
          deleteDishDoc(id)
            .then(() => showToast(`Deleted "${dish?.name || "dish"}" from cloud menu.`))
            .catch(() => showToast("Could not delete dish from cloud.", "error"));
          return;
        }
        rest.foods = rest.foods.filter(f => f.id !== id);
        rest.reviews = rest.reviews.filter(r => r.dishId !== id);
        saveState();
        renderHeaderAndBadges();
        renderMenuManager();
        renderMenu();
        showToast(`Deleted "${dish?.name || "dish"}" from menu.`);
        return;
      }

      const editRestBtn = event.target.closest("[data-edit-rest]");
      if (editRestBtn) {
        openEditRestaurantModal(editRestBtn.dataset.editRest);
        return;
      }

      const deleteRestBtn = event.target.closest("[data-delete-rest]");
      if (deleteRestBtn) {
        openDeleteRestaurantModal(deleteRestBtn.dataset.deleteRest);
        return;
      }

      const switchRestBtn = event.target.closest("[data-switch-rest]");
      if (switchRestBtn) {
        switchOrCreateRestaurant(switchRestBtn.dataset.switchRest);
        attachActiveCloudListener();
        renderCloudStrip();
        showToast(`Switched to ${getActiveRestaurant().name}.`, "success");
      }
    });

    // Header shortcuts
    document.getElementById("brandHomeLink").addEventListener("click", e => {
      e.preventDefault();
      switchView("rate");
    });
    document.getElementById("activeRestaurantBtn").addEventListener("click", () => switchView("qr"));

    // Search & sort
    document.getElementById("searchInput").addEventListener("input", renderMenu);
    document.getElementById("sortSelect").addEventListener("change", renderMenu);
    document.getElementById("perfSortSelect").addEventListener("change", () => {
      renderPerfTable(analyzeRestaurant(getActiveRestaurant()));
    });

    // Feedback feed filters
    document.getElementById("feedDishFilter").addEventListener("change", () => renderFeedbackFeed(getActiveRestaurant()));
    document.getElementById("feedSentimentFilter").addEventListener("change", () => renderFeedbackFeed(getActiveRestaurant()));
    document.getElementById("clearTagFilterBtn").addEventListener("click", () => {
      activeTagFilter = "";
      renderFeedbackFeed(getActiveRestaurant());
    });

    // Sample data clear
    document.getElementById("clearSampleBtn").addEventListener("click", () => {
      const rest = getActiveRestaurant();
      rest.reviews = rest.reviews.filter(r => !r.isSample);
      rest.isDemoSeeded = false;
      rest.statuses = {};
      saveState();
      renderHeaderAndBadges();
      renderMenu();
      renderInsights();
      showToast("Sample reviews cleared. Ready for live feedback!", "success");
    });

    // Exports & Print
    document.getElementById("exportCsvBtn").addEventListener("click", exportCsv);
    document.getElementById("exportJsonBtn").addEventListener("click", exportJson);
    document.getElementById("printReportBtn").addEventListener("click", () => window.print());

    // Modals
    document.getElementById("closeRatingModal").addEventListener("click", closeRatingModal);
    document.getElementById("cancelRatingBtn").addEventListener("click", closeRatingModal);
    document.getElementById("ratingForm").addEventListener("submit", handleRatingSubmit);
    document.getElementById("ratingModal").addEventListener("click", e => {
      if (e.target.id === "ratingModal") closeRatingModal();
    });

    document.getElementById("openCustomDishBtn").addEventListener("click", openCustomDishModal);
    document.getElementById("closeCustomDishModal").addEventListener("click", closeCustomDishModal);
    document.getElementById("cancelCustomDishBtn").addEventListener("click", closeCustomDishModal);
    document.getElementById("customDishForm").addEventListener("submit", handleCustomDishSubmit);
    document.getElementById("customDishModal").addEventListener("click", e => {
      if (e.target.id === "customDishModal") closeCustomDishModal();
    });

    document.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        closeTopmostModal();
      }
    });

    // Slide-out navigation drawer triggers
    const mobileMenuBtn = document.getElementById("mobileMenuBtn");
    const mobileMoreTab = document.getElementById("mobileMoreTab");
    const closeNavDrawerBtn = document.getElementById("closeNavDrawerBtn");
    const navDrawerEl = document.getElementById("navDrawer");
    const drawerSwitchRestBtn = document.getElementById("drawerSwitchRestBtn");
    if (mobileMenuBtn) mobileMenuBtn.addEventListener("click", openNavDrawer);
    if (mobileMoreTab) mobileMoreTab.addEventListener("click", openNavDrawer);
    if (closeNavDrawerBtn) closeNavDrawerBtn.addEventListener("click", () => closeNavDrawer());
    if (navDrawerEl) {
      navDrawerEl.addEventListener("click", e => {
        if (e.target.id === "navDrawer") closeNavDrawer();
      });
    }
    if (drawerSwitchRestBtn) {
      drawerSwitchRestBtn.addEventListener("click", () => {
        closeNavDrawer({ skipHistoryPop: true });
        switchView("qr", { replace: true });
      });
    }

    // Auto-generated Bill modal
    document.getElementById("closeBillModal").addEventListener("click", closeBillModal);
    document.getElementById("billModal").addEventListener("click", e => {
      if (e.target.id === "billModal") closeBillModal();
    });
    document.getElementById("printBillBtn").addEventListener("click", () => printCurrentBill(false));
    document.getElementById("printBill58Btn")?.addEventListener("click", () => printCurrentBill(true));
    document.getElementById("shareBillBtn").addEventListener("click", shareCurrentBill);
    const handleBillPaymentAction = async (btn, status, method = null) => {
      if (!activeBillOrder) return;
      const oid = activeBillOrder.id;
      if (!isCurrentUserOwner(activeBillOrder.restaurantId)) return;
      btn.disabled = true;
      try {
        await markOrderPayment(oid, status, method);
        if (status === "paid") {
          showToast(`Payment marked done (${formatPaymentMethodLabel(method)})!`, "success");
        } else {
          showToast("Payment reset to pending.");
        }
      } catch (err) {
        console.error(err);
        showToast("Could not update payment status.", "error");
      } finally {
        btn.disabled = false;
      }
    };
    const billPaidUpiBtn = document.getElementById("billMarkPaidUpiBtn");
    if (billPaidUpiBtn) {
      billPaidUpiBtn.addEventListener("click", () => handleBillPaymentAction(billPaidUpiBtn, "paid", "upi"));
    }
    const billPaidCashBtn = document.getElementById("billMarkPaidCashBtn");
    if (billPaidCashBtn) {
      billPaidCashBtn.addEventListener("click", () => handleBillPaymentAction(billPaidCashBtn, "paid", "cash"));
    }
    const billUnpaidBtn = document.getElementById("billMarkUnpaidBtn");
    if (billUnpaidBtn) {
      billUnpaidBtn.addEventListener("click", () => handleBillPaymentAction(billUnpaidBtn, "unpaid", null));
    }

    // Pay via UPI QR bar & modal
    document.getElementById("openPayModalBtn").addEventListener("click", () => {
      const upi = getActiveUpiDetails();
      if (!upi.upiId && isCurrentUserOwner()) {
        openEditRestaurantModal(getActiveRestaurant().id);
        return;
      }
      openPayModal();
    });
    document.getElementById("upiQrBarBtn").addEventListener("click", () => {
      const upi = getActiveUpiDetails();
      if (!upi.upiId && isCurrentUserOwner()) {
        openEditRestaurantModal(getActiveRestaurant().id);
        return;
      }
      openPayModal();
    });
    const toggleFullMenuBtn = document.getElementById("toggleFullMenuBtn");
    if (toggleFullMenuBtn) {
      toggleFullMenuBtn.addEventListener("click", () => {
        showFullMenuOverride = !showFullMenuOverride;
        renderMenu();
      });
    }
    const menuGridForToggle = document.getElementById("menuGrid");
    if (menuGridForToggle) {
      menuGridForToggle.addEventListener("click", e => {
        if (e.target.closest("[data-show-full-menu]")) {
          showFullMenuOverride = true;
          renderMenu();
        }
      });
    }
    document.getElementById("myOrdersPayBtn").addEventListener("click", () => {
      const amt = getSuggestedPayAmount();
      closeMyOrdersModal({ skipHistoryPop: true });
      openPayModal(amt > 0 ? amt : null);
    });
    document.getElementById("closePayModal").addEventListener("click", closePayModal);
    document.getElementById("payModal").addEventListener("click", e => {
      if (e.target.id === "payModal") closePayModal();
    });
    document.getElementById("payAmountInput").addEventListener("input", renderPayModalQr);
    document.getElementById("payUtrForm")?.addEventListener("submit", handlePayUtrSubmit);
    const payOrderSelectEl = document.getElementById("payOrderSelect");
    if (payOrderSelectEl) {
      payOrderSelectEl.addEventListener("change", () => {
        payTargetOrderId = payOrderSelectEl.value || null;
        renderPayUtrSection();
        const amt = getSuggestedPayAmount(payTargetOrderId);
        document.getElementById("payAmountInput").value = amt > 0 ? String(Math.round(amt * 100) / 100) : "";
        renderPayModalQr();
      });
    }
    const payUtrInputEl = document.getElementById("payUtrInput");
    if (payUtrInputEl) {
      payUtrInputEl.addEventListener("input", () => {
        const cleaned = payUtrInputEl.value.replace(/\D+/g, "").slice(0, 12);
        if (payUtrInputEl.value !== cleaned) payUtrInputEl.value = cleaned;
      });
    }
    document.getElementById("downloadPayQrBtn")?.addEventListener("click", () => {
      const box = document.getElementById("payUpiQrBox");
      if (!box) return;
      const srcCanvas = box.querySelector("canvas");
      const srcImg = box.querySelector("img");
      const exportFromDrawable = (drawable, w, h) => {
        const pad = 28;
        const out = document.createElement("canvas");
        out.width = w + pad * 2;
        out.height = h + pad * 2;
        const ctx = out.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, out.width, out.height);
        ctx.drawImage(drawable, pad, pad, w, h);
        const a = document.createElement("a");
        a.href = out.toDataURL("image/png");
        a.download = "DineFlow-UPI-QR.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        showToast("QR image saved! Open GPay/PhonePe/Paytm → Scan from Gallery.", "success");
      };
      if (srcCanvas && srcCanvas.width > 0) {
        exportFromDrawable(srcCanvas, srcCanvas.width, srcCanvas.height);
      } else if (srcImg && srcImg.src) {
        const a = document.createElement("a");
        a.href = srcImg.src;
        a.download = "DineFlow-UPI-QR.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        showToast("QR image saved! Open GPay/PhonePe/Paytm → Scan from Gallery.", "success");
      } else {
        showToast("QR code is still loading. Please try again in a moment.", "info");
      }
    });
    document.getElementById("copyUpiIdBtn").addEventListener("click", async () => {
      const upi = getActiveUpiDetails();
      if (!upi.upiId || !isCurrentUserOwner(upi.restId)) return;
      try {
        await navigator.clipboard.writeText(upi.upiId);
        showToast(`Copied UPI ID: ${upi.upiId}`, "success");
      } catch (_) {
        showToast(`UPI ID: ${upi.upiId}`, "info");
      }
    });
    document.getElementById("ownerSetupUpiBtn").addEventListener("click", () => {
      const restId = getActiveRestaurant().id;
      closePayModal({ skipHistoryPop: true });
      if (restId) openEditRestaurantModal(restId);
    });
    ["editRestUpiId", "editRestUpiName", "editRestNameInput"].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("input", renderEditUpiPreview);
    });

    // Notifications center
    document.getElementById("notifBellBtn").addEventListener("click", openNotifModal);
    document.getElementById("closeNotifModal").addEventListener("click", closeNotifModal);
    document.getElementById("notifModal").addEventListener("click", e => {
      if (e.target.id === "notifModal") closeNotifModal();
    });
    document.getElementById("enableNotifBtn").addEventListener("click", requestNotifPermission);
    document.getElementById("notifSoundToggle").addEventListener("click", () => {
      notifPrefs.sound = !notifPrefs.sound;
      saveNotifPrefs();
      renderNotifSettings();
      if (notifPrefs.sound) playNotifChime();
    });
    document.getElementById("notifLoudToggle")?.addEventListener("click", () => {
      notifPrefs.loud = !notifPrefs.loud;
      if (notifPrefs.loud) notifPrefs.sound = true;
      saveNotifPrefs();
      renderNotifSettings();
      if (notifPrefs.loud) playNotifChime(true);
    });
    document.getElementById("notifRepeatToggle")?.addEventListener("click", () => {
      notifPrefs.repeatAlert = !notifPrefs.repeatAlert;
      saveNotifPrefs();
      renderNotifSettings();
    });
    document.querySelectorAll("[data-vib-level]").forEach(btn => {
      btn.addEventListener("click", () => {
        const lv = btn.getAttribute("data-vib-level") || "strong";
        notifPrefs.vibrateLevel = VALID_VIBRATE_LEVELS.has(lv) ? lv : "strong";
        notifPrefs.vibrate = notifPrefs.vibrateLevel !== "off";
        saveNotifPrefs();
        renderNotifSettings();
        if (notifPrefs.vibrateLevel !== "off") vibratePhone(notifPrefs.vibrateLevel);
        else showToast("Vibration turned off.", "info");
      });
    });
    document.querySelectorAll("[data-notif-style]").forEach(sel => {
      sel.addEventListener("change", () => {
        const k = sel.getAttribute("data-notif-style");
        if (!k || !VALID_ALERT_STYLES.has(sel.value)) return;
        notifPrefs.styles = notifPrefs.styles || { ...DEFAULT_ALERT_STYLES };
        notifPrefs.styles[k] = sel.value;
        saveNotifPrefs();
        showToast("Alert style saved!", "success");
      });
    });
    document.getElementById("alertBannerCloseBtn")?.addEventListener("click", dismissAlertBanner);
    document.getElementById("alertBannerOpenBtn")?.addEventListener("click", () => {
      const v = activeAlertView;
      dismissAlertBanner();
      handleNotifViewJump(v);
    });
    document.getElementById("alertOverlayDismissBtn")?.addEventListener("click", () => {
      dismissAlertOverlay();
      popModalHistoryIfTop("alertOverlayModal", { skipHistoryPop: true });
    });
    document.getElementById("alertOverlayOpenBtn")?.addEventListener("click", () => {
      const v = activeAlertView;
      dismissAlertOverlay();
      popModalHistoryIfTop("alertOverlayModal", { skipHistoryPop: true });
      handleNotifViewJump(v);
    });
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", ev => {
        if (ev.data?.type === "DINEFLOW_OPEN_VIEW" && ev.data?.view) {
          handleNotifViewJump(String(ev.data.view));
        }
      });
    }
    document.getElementById("testNotifBtn").addEventListener("click", () => {
      const testType = isCurrentUserOwner() ? "order" : "access";
      const style = getAlertStyleForType(testType);
      if (style === "off") {
        showToast("Selected alert style is Silent — pick Banner, Pop-up, or Full-Screen to preview.", "info");
        return;
      }
      pushNotification({
        type: testType,
        title: "Test Alert · Table 5",
        body: `Vibration: ${notifPrefs.vibrateLevel.toUpperCase()} · Style: ${style.toUpperCase()} — Alerts are working!`,
        view: isCurrentUserOwner() ? "orders" : "owner-auth",
        tag: `foodrate-test-alert-${Date.now()}`
      });
      if ("Notification" in window && Notification.permission !== "granted") {
        showToast("Tap 'Enable Alerts' above for Android status-bar & closed-app popups.", "info");
      } else if (webPushActive && currentUser) {
        getCurrentUserIdToken().then(token => {
          if (!token) return;
          fetch("/api/push/test", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` }
          }).catch(() => {});
        }).catch(() => {});
      }
    });
    document.getElementById("markAllNotifReadBtn").addEventListener("click", () => {
      notifications.forEach(n => { n.read = true; });
      saveNotifications();
      updateNotifBell();
      renderNotifList();
    });
    document.getElementById("clearNotifBtn").addEventListener("click", () => {
      notifications = [];
      saveNotifications();
      updateNotifBell();
      renderNotifList();
    });
    document.getElementById("notifList").addEventListener("click", e => {
      const btn = e.target.closest("[data-notif-id]");
      if (!btn) return;
      const target = notifications.find(n => n.id === btn.dataset.notifId);
      if (!target) return;
      target.read = true;
      saveNotifications();
      updateNotifBell();
      closeNotifModal({ skipHistoryPop: true });
      handleNotifViewJump(target.view);
    });

    // Table Ordering & My Orders modals
    document.getElementById("openOrderModalBtn").addEventListener("click", openOrderModal);
    document.getElementById("closeOrderModal").addEventListener("click", closeOrderModal);
    document.getElementById("orderModal").addEventListener("click", e => {
      if (e.target.id === "orderModal") closeOrderModal();
    });
    document.getElementById("clearCartBtn").addEventListener("click", () => {
      clearCart();
      closeOrderModal();
    });
    document.getElementById("orderForm").addEventListener("submit", handleOrderSubmit);

    document.getElementById("openMyOrdersBtn").addEventListener("click", openMyOrdersModal);
    document.getElementById("closeMyOrdersModal").addEventListener("click", closeMyOrdersModal);
    document.getElementById("myOrdersModal").addEventListener("click", e => {
      if (e.target.id === "myOrdersModal") closeMyOrdersModal();
    });

    const qrTableEl = document.getElementById("qrTableInput");
    if (qrTableEl) {
      qrTableEl.addEventListener("input", () => {
        const rest = getActiveRestaurant();
        if (!rest.isEmpty && rest.id) generateQrFor(rest.id, rest.name, false);
      });
    }

    document.addEventListener("change", e => {
      const qtyInput = e.target.closest("[data-cart-qty]");
      if (qtyInput) {
        setCartQty(qtyInput.dataset.cartQty, qtyInput.value);
      }
    });

    document.addEventListener("click", async e => {
      const billBtn = e.target.closest("[data-view-bill]");
      if (billBtn) {
        const oid = billBtn.dataset.viewBill;
        const found = ownerOrders.find(o => o.id === oid);
        if (found && isCurrentUserOwner(found.restaurantId)) {
          openBillModal(found);
        }
        return;
      }
      const markPayBtn = e.target.closest("[data-mark-pay]");
      if (markPayBtn) {
        const oid = markPayBtn.dataset.markPay;
        const method = markPayBtn.dataset.payMethod;
        const found = ownerOrders.find(o => o.id === oid);
        if (!found || !isCurrentUserOwner(found.restaurantId)) return;
        markPayBtn.disabled = true;
        try {
          await markOrderPayment(oid, "paid", method);
          showToast(`Payment marked done (${formatPaymentMethodLabel(method)})!`, "success");
        } catch (err) {
          console.error(err);
          showToast("Could not mark payment done.", "error");
        } finally {
          markPayBtn.disabled = false;
        }
        return;
      }
      const claimUpiBtn = e.target.closest("[data-claim-upi-order]");
      if (claimUpiBtn) {
        const orderId = claimUpiBtn.dataset.claimUpiOrder;
        closeMyOrdersModal({ skipHistoryPop: true });
        openPayModal(null, orderId);
        return;
      }
      const rejectClaimBtn = e.target.closest("[data-reject-claim]");
      if (rejectClaimBtn) {
        const oid = rejectClaimBtn.dataset.rejectClaim;
        const found = ownerOrders.find(o => o.id === oid);
        if (!found || !isCurrentUserOwner(found.restaurantId)) return;
        rejectClaimBtn.disabled = true;
        try {
          await rejectOrderUpiClaim(oid);
          showToast("UTR claim cleared — customer can resubmit.", "info");
        } catch (err) {
          console.error(err);
          showToast("Could not clear UTR claim.", "error");
        } finally {
          rejectClaimBtn.disabled = false;
        }
        return;
      }
      const copyUtrBtn = e.target.closest("[data-copy-utr]");
      if (copyUtrBtn) {
        const ref = copyUtrBtn.dataset.copyUtr;
        try {
          await navigator.clipboard.writeText(ref);
          showToast(`Copied UTR: ${formatUtrDisplay(ref)}`, "success");
        } catch (_) {
          showToast(`UTR: ${formatUtrDisplay(ref)}`, "info");
        }
        return;
      }
      const markUnpaidBtn = e.target.closest("[data-mark-unpaid]");
      if (markUnpaidBtn) {
        const oid = markUnpaidBtn.dataset.markUnpaid;
        const found = ownerOrders.find(o => o.id === oid);
        if (!found || !isCurrentUserOwner(found.restaurantId)) return;
        markUnpaidBtn.disabled = true;
        try {
          await markOrderPayment(oid, "unpaid", null);
          showToast("Payment reset to pending.");
        } catch (err) {
          console.error(err);
          showToast("Could not update payment status.", "error");
        } finally {
          markUnpaidBtn.disabled = false;
        }
        return;
      }
      const addBtn = e.target.closest("[data-cart-add]");
      if (addBtn) {
        addToCart(addBtn.dataset.cartAdd);
        return;
      }
      const incBtn = e.target.closest("[data-cart-inc]");
      if (incBtn) {
        updateCartQty(incBtn.dataset.cartInc, 1);
        return;
      }
      const decBtn = e.target.closest("[data-cart-dec]");
      if (decBtn) {
        updateCartQty(decBtn.dataset.cartDec, -1);
        return;
      }
      const filterBtn = e.target.closest("[data-order-filter]");
      if (filterBtn) {
        orderFilter = filterBtn.dataset.orderFilter;
        renderOrdersView();
        return;
      }
      const statusBtn = e.target.closest("[data-order-status]");
      if (statusBtn) {
        const orderId = statusBtn.dataset.orderStatus;
        const nextStatus = statusBtn.dataset.nextStatus;
        statusBtn.disabled = true;
        try {
          await updateOrderStatus(orderId, nextStatus);
          showToast(`Order marked ${orderStatusLabel(nextStatus)}.`, "success");
        } catch (err) {
          console.error(err);
          showToast("Could not update order status.", "error");
        } finally {
          statusBtn.disabled = false;
        }
        return;
      }
      const payOrdBtn = e.target.closest("[data-pay-order-qr]");
      if (payOrdBtn) {
        const oid = payOrdBtn.dataset.payOrderQr;
        const found = customerOrders.find(o => o.id === oid);
        if (found) openPayModalForOrder(found);
        return;
      }
      const cancelOrderBtn = e.target.closest("[data-cancel-order]");
      if (cancelOrderBtn) {
        const orderId = cancelOrderBtn.dataset.cancelOrder;
        cancelOrderBtn.disabled = true;
        try {
          await updateOrderStatus(orderId, "cancelled");
          showToast("Order cancelled.");
        } catch (err) {
          console.error(err);
          showToast("Could not cancel order — it may already be preparing or paid.", "error");
        } finally {
          cancelOrderBtn.disabled = false;
        }
        return;
      }
      const delOrderBtn = e.target.closest("[data-delete-order]");
      if (delOrderBtn) {
        const orderId = delOrderBtn.dataset.deleteOrder;
        delOrderBtn.disabled = true;
        try {
          await deleteOrderDoc(orderId);
          showToast("Order removed.");
        } catch (err) {
          console.error(err);
          showToast("Could not remove order.", "error");
        } finally {
          delOrderBtn.disabled = false;
        }
      }
    });

    // Edit & Delete Restaurant modals
    document.getElementById("closeEditRestModal").addEventListener("click", closeEditRestaurantModal);
    document.getElementById("cancelEditRestBtn").addEventListener("click", closeEditRestaurantModal);
    document.getElementById("editRestaurantModal").addEventListener("click", e => {
      if (e.target.id === "editRestaurantModal") closeEditRestaurantModal();
    });

    document.getElementById("editRestaurantForm").addEventListener("submit", async e => {
      e.preventDefault();
      const restId = editingRestaurantId || document.getElementById("editRestId").value;
      const newName = document.getElementById("editRestNameInput").value.trim();
      const isPublic = (document.querySelector('input[name="editRestVisibility"]:checked')?.value || "public") === "public";
      const upiId = (document.getElementById("editRestUpiId")?.value || "").trim();
      const upiPayeeName = sanitizeUpiPayeeLocal(document.getElementById("editRestUpiName")?.value || "");
      const cuisine = (document.getElementById("editRestCuisine")?.value || "").trim().slice(0, 60);
      const priceRange = (document.getElementById("editRestPriceRange")?.value || "").trim();
      const description = (document.getElementById("editRestDesc")?.value || "").trim().slice(0, 400);
      const city = (document.getElementById("editRestCity")?.value || "").trim().slice(0, 60);
      const phone = (document.getElementById("editRestPhone")?.value || "").trim().slice(0, 24);
      const address = (document.getElementById("editRestAddress")?.value || "").trim().slice(0, 200);
      const latRaw = (document.getElementById("editRestLat")?.value || "").trim();
      const lngRaw = (document.getElementById("editRestLng")?.value || "").trim();
      let locationObj;
      if (latRaw !== "" && lngRaw !== "") {
        const lat = Number(latRaw);
        const lng = Number(lngRaw);
        if (Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180) {
          locationObj = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
        } else {
          showToast("Latitude must be -90..90 and Longitude -180..180.", "error");
          return;
        }
      }
      if (!restId || !newName) return;
      if (upiId && !isValidUpiIdFormat(upiId)) {
        showToast("Please enter a valid UPI ID (e.g. yourname@okaxis or 9876543210@ybl).", "error");
        document.getElementById("editRestUpiId")?.focus();
        return;
      }

      const metaPayload = { upiId, upiPayeeName, cuisine, priceRange, description, city, phone, address };
      if (draftRestCoverImage !== null) metaPayload.coverImage = draftRestCoverImage;
      if (locationObj) metaPayload.location = locationObj;

      const saveBtn = document.getElementById("saveEditRestBtn");
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
      try {
        const cloudRest = cloudRestaurants[restId];
        if (cloudRest && currentUser) {
          const saved = await upsertRestaurant(restId, newName, isPublic, cloudRest, metaPayload);
          if (saved) cloudRestaurants[restId] = saved;
        }
        if (state.restaurants[restId]) {
          Object.assign(state.restaurants[restId], {
            name: newName,
            isPublic,
            ...metaPayload
          });
        }
        const pubRestIdx = publicRestaurantsList.findIndex(r => r.id === restId);
        if (pubRestIdx >= 0) {
          publicRestaurantsList[pubRestIdx] = { ...publicRestaurantsList[pubRestIdx], name: newName, isPublic, ...metaPayload };
        }
        if (ownerMapFormHydratedFor === restId) ownerMapFormHydratedFor = "";
        saveState();
        closeEditRestaurantModal();
        renderHeaderAndBadges();
        renderQrView();
        renderCloudStrip();
        if (activeView === "menu") renderMenuManager();
        if (activeView === "discover") renderDiscoverView();
        if (activeView === "map") renderMapView();
        showToast(`Updated "${newName}" (${isPublic ? "Public" : "Private"}${upiId ? " · UPI QR on" : ""}).`, "success");
      } catch (err) {
        console.error(err);
        showToast(err?.message || "Could not update restaurant.", "error");
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = "Save Changes";
      }
    });

    document.getElementById("closeDeleteRestModal").addEventListener("click", closeDeleteRestaurantModal);
    document.getElementById("cancelDeleteRestBtn").addEventListener("click", closeDeleteRestaurantModal);
    document.getElementById("deleteRestaurantModal").addEventListener("click", e => {
      if (e.target.id === "deleteRestaurantModal") closeDeleteRestaurantModal();
    });

    document.getElementById("confirmDeleteRestBtn").addEventListener("click", async () => {
      const restId = pendingDeleteRestId;
      if (!restId) return;
      const cloudRest = cloudRestaurants[restId];
      const deletedName = cloudRest?.name || state.restaurants[restId]?.name || restId;
      const btn = document.getElementById("confirmDeleteRestBtn");
      btn.disabled = true;
      btn.textContent = "Deleting...";

      try {
        if (cloudRest && currentUser) {
          await deleteRestaurantCascade(restId);
          delete cloudRestaurants[restId];
        }
        delete state.restaurants[restId];

        const nextOwnedId = Object.keys(cloudRestaurants).find(id => currentUser && cloudRestaurants[id].ownerId === currentUser.uid);
        const nextLocalId = Object.keys(state.restaurants)[0];
        const nextId = nextOwnedId || nextLocalId;

        if (state.activeRestaurantId === restId) {
          if (nextId) {
            state.activeRestaurantId = nextId;
            if (!state.restaurants[nextId] && cloudRestaurants[nextId]) {
              state.restaurants[nextId] = {
                id: nextId,
                name: cloudRestaurants[nextId].name,
                ownerId: cloudRestaurants[nextId].ownerId,
                isPublic: cloudRestaurants[nextId].isPublic,
                isDemoSeeded: false,
                foods: [],
                reviews: [],
                statuses: {}
              };
            }
          } else {
            state = createInitialState();
          }
          const nextUrl = new URL(window.location.href);
          nextUrl.searchParams.set("restaurant", state.activeRestaurantId);
          window.history.replaceState({}, "", nextUrl.href);
        }

        saveState();
        closeDeleteRestaurantModal();
        attachActiveCloudListener();
        renderHeaderAndBadges();
        renderCategories();
        renderMenu();
        renderQrView();
        renderCloudStrip();
        if (activeView === "menu") renderMenuManager();
        if (activeView === "insights") renderInsights();
        showToast(`Deleted "${deletedName}" and its dishes, reviews & orders.`, "success");
      } catch (err) {
        console.error(err);
        btn.disabled = false;
        btn.textContent = "Delete Restaurant";
        showToast(err?.message || "Could not delete restaurant right now.", "error");
      }
    });

    // Menu Manager form & Dish Photo Upload
    document.getElementById("dishForm").addEventListener("submit", handleDishFormSubmit);
    document.getElementById("cancelEditDishBtn").addEventListener("click", resetDishForm);

    document.getElementById("dishImageFileInput").addEventListener("change", async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      const hint = document.getElementById("dishPhotoHint");
      if (hint) hint.textContent = "Optimizing photo...";
      try {
        const compressed = await compressImageFile(file);
        draftDishImageData = compressed;
        draftDishImageCleared = false;
        document.getElementById("dishImageInput").value = "";
        const kb = Math.round((compressed.length * 0.75) / 1024);
        updateDishPhotoPreview(compressed, `Photo ready (~${kb} KB)`);
      } catch (err) {
        console.error(err);
        e.target.value = "";
        updateDishPhotoPreview(draftDishImageData || document.getElementById("dishImageInput").value, "Auto-compressed for fast mobile loading");
        showToast(err?.message || "Could not process selected photo.", "error");
      }
    });

    document.getElementById("dishImageInput").addEventListener("input", e => {
      const val = e.target.value.trim();
      if (val) {
        draftDishImageData = "";
        draftDishImageCleared = false;
        const fileInput = document.getElementById("dishImageFileInput");
        if (fileInput) fileInput.value = "";
        updateDishPhotoPreview(val, safeImageUrl(val) ? "Image URL preview ready" : "Enter a valid https:// image URL");
      } else if (!draftDishImageData) {
        updateDishPhotoPreview("");
      }
    });

    document.getElementById("clearDishImageBtn").addEventListener("click", () => {
      draftDishImageData = "";
      draftDishImageCleared = true;
      const fileInput = document.getElementById("dishImageFileInput");
      if (fileInput) fileInput.value = "";
      document.getElementById("dishImageInput").value = "";
      updateDishPhotoPreview("", "Photo removed — styled card will be shown");
    });

    // QR Generator & Scanner
    document.getElementById("qrForm").addEventListener("submit", async e => {
      e.preventDefault();
      if (!hasOwnerApproval()) {
        showToast("Admin permission is required before creating a restaurant.", "error");
        switchView("owner-auth");
        return;
      }
      const name = document.getElementById("restaurantName").value.trim();
      const id = slugify(document.getElementById("restaurantId").value);
      const upiId = (document.getElementById("restaurantUpiId")?.value || "").trim();
      const upiPayeeName = sanitizeUpiPayeeLocal(document.getElementById("restaurantUpiName")?.value || "");
      if (!name || !id) return;
      if (upiId && !isValidUpiIdFormat(upiId)) {
        showToast("Please enter a valid UPI ID (e.g. yourname@okaxis or 9876543210@ybl).", "error");
        document.getElementById("restaurantUpiId")?.focus();
        return;
      }
      switchOrCreateRestaurant(id, name);
      if (state.restaurants[id]) {
        state.restaurants[id].upiId = upiId;
        state.restaurants[id].upiPayeeName = upiPayeeName;
        saveState();
      }
      if (currentUser) {
        try {
          const existing = cloudRestaurants[id] || null;
          const keepPublic = existing ? existing.isPublic !== false : true;
          const saved = await upsertRestaurant(id, name, keepPublic, existing, { upiId, upiPayeeName });
          if (saved) cloudRestaurants[id] = saved;
          attachActiveCloudListener();
          renderHeaderAndBadges();
          renderMenu();
          renderQrView();
          showToast(`Saved "${name}" to cloud & updated QR code.`, "success");
        } catch (err) {
          console.error(err);
          showToast(err?.message?.includes("owner") || err?.message?.includes("already owned") ? err.message : `Could not save "${name}" — check approval and Restaurant ID.`, "error");
        }
      } else {
        renderQrView();
        showToast(`Saved "${name}" & updated QR code.`, "success");
      }
      generateQrFor(id, name, true);
      renderCloudStrip();
    });

    document.getElementById("newBlankRestaurantBtn").addEventListener("click", async () => {
      if (!hasOwnerApproval()) {
        showToast("Admin permission is required before creating a restaurant.", "error");
        switchView("owner-auth");
        return;
      }
      const name = prompt("Name of the new restaurant:");
      if (!name || !name.trim()) return;
      const cleanName = name.trim();
      const id = slugify(cleanName);
      switchOrCreateRestaurant(id, cleanName, true);
      if (currentUser) {
        try {
          const existing = cloudRestaurants[id] || null;
          const saved = await upsertRestaurant(id, cleanName, existing ? existing.isPublic !== false : true, existing);
          if (saved) cloudRestaurants[id] = saved;
          attachActiveCloudListener();
          renderHeaderAndBadges();
          renderMenu();
          renderQrView();
        } catch (err) {
          console.error(err);
          showToast(err?.message || "Could not save restaurant to cloud.", "error");
        }
      } else {
        renderQrView();
      }
      renderCloudStrip();
      showToast(`Created blank restaurant "${cleanName}". Add dishes in Menu tab.`, "success");
    });

    document.getElementById("downloadQR").addEventListener("click", () => {
      const container = document.getElementById("qrcode");
      const img = container.querySelector("img");
      const canvas = container.querySelector("canvas");
      const url = img?.src || (canvas ? canvas.toDataURL("image/png") : "");
      if (!url) {
        showToast("Generate a QR code first.", "error");
        return;
      }
      const link = document.createElement("a");
      link.href = url;
      link.download = `${getActiveRestaurant().id}-qr.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      showToast("QR PNG downloaded.", "success");
    });

    document.getElementById("copyQrLinkBtn").addEventListener("click", async () => {
      const link = buildRestaurantLink(getActiveRestaurant().id);
      try {
        await navigator.clipboard.writeText(link);
        showToast("Share link copied to clipboard!", "success");
      } catch (_) {
        showToast("Copy failed — select the link shown below the QR code.", "error");
      }
    });

    document.getElementById("startScanner").addEventListener("click", startQrScanner);
    document.getElementById("stopScanner").addEventListener("click", stopQrScanner);

    document.getElementById("manualCodeForm").addEventListener("submit", e => {
      e.preventDefault();
      const raw = slugify(document.getElementById("manualRestaurantId").value);
      if (!raw) return;
      switchOrCreateRestaurant(raw, "", true);
      qrCustomerLocked = true;
      applyAppModeUi();
      attachActiveCloudListener();
      renderCloudStrip();
      document.getElementById("manualRestaurantId").value = "";
      showToast(`Opening menu for "${raw}"...`, "success");
      switchView("rate");
    });

    // Google Sign-In / Sign-Out controls — launch portal is strictly Owner & Admin
    document.getElementById("googleSignInBtn").addEventListener("click", () => {
      switchView("owner-auth");
    });
    document.getElementById("authUserBtn").addEventListener("click", () => {
      switchView(hasOwnerApproval() || isCurrentUserOwner() ? "owner-auth" : "customer-auth");
    });
    document.getElementById("ownerGoogleSignInBtn").addEventListener("click", () => handleGoogleSignInClick("owner-auth"));
    document.getElementById("customerGoogleSignInBtn").addEventListener("click", () => handleGoogleSignInClick("rate"));
    document.getElementById("ownerGoInsightsBtn").addEventListener("click", () => switchView("insights"));
    document.getElementById("ownerGoMenuBtn").addEventListener("click", () => switchView("menu"));

    const closeLogoutModal = () => {
      const m = document.getElementById("logoutConfirmModal");
      if (m) { m.hidden = true; m.setAttribute("aria-hidden", "true"); }
      syncBodyModalLock();
    };
    const openLogoutModal = () => {
      if (typeof closeNavDrawer === "function") closeNavDrawer();
      const m = document.getElementById("logoutConfirmModal");
      if (m) { m.hidden = false; m.setAttribute("aria-hidden", "false"); }
      syncBodyModalLock();
    };
    const performSignOut = async () => {
      const confirmBtn = document.getElementById("logoutConfirmBtn");
      if (confirmBtn) confirmBtn.disabled = true;
      try {
        await unsubscribeWebPush().catch(() => {});
        await window.__dineflowAccounts?.revokeCurrentSession?.();
        previewFromMode = "";
        qrCustomerLocked = false;
        await signOutUser();
        cloudRestaurants = {};
        myOwnerAccess = { isAdmin: false, isApproved: false, request: null, loaded: false };
        adminRequests = [];
        adminApproved = [];
        ownerOrders = [];
        customerOrders = [];
        cart.clear();
        state = createInitialState();
        saveState();
        window.__dineflowAccounts?.selectLoginMode?.("customer");
        closeLogoutModal();
        applyAppModeUi();
        renderHeaderAndBadges();
        renderMenu();
        renderQrView();
        renderAuthPages();
        switchView("owner-auth", { replace: true });
        showToast("Signed out successfully.", "success");
      } catch (err) {
        showToast("Could not sign out right now.", "error");
      } finally {
        if (confirmBtn) confirmBtn.disabled = false;
      }
    };
    const closeAccessRevokedModal = () => {
      const m = document.getElementById("accessRevokedModal");
      if (m) { m.hidden = true; m.setAttribute("aria-hidden", "true"); }
      syncBodyModalLock();
    };
    let forceSignOutInFlight = false;
    const forceSignOutWithNotice = async (title = "Access Suspended", message = "Your access has been suspended by Admin.") => {
      if (forceSignOutInFlight) return;
      forceSignOutInFlight = true;
      try {
        if (typeof closeNavDrawer === "function") closeNavDrawer();
        ALL_MODAL_IDS.forEach(id => {
          if (id !== "accessRevokedModal" && isModalVisible(id)) closeModalById(id, { skipHistoryPop: true });
        });
        await unsubscribeWebPush().catch(() => {});
        await window.__dineflowAccounts?.revokeCurrentSession?.().catch(() => {});
        previewFromMode = "";
        qrCustomerLocked = false;
        await signOutUser().catch(() => {});
        cloudRestaurants = {};
        myOwnerAccess = { isAdmin: false, isApproved: false, isSuspended: false, request: null, loaded: false };
        adminRequests = [];
        adminApproved = [];
        ownerOrders = [];
        customerOrders = [];
        cart.clear();
        state = createInitialState();
        saveState();
        window.__dineflowAccounts?.selectLoginMode?.("customer");
        applyAppModeUi();
        renderHeaderAndBadges();
        renderMenu();
        renderQrView();
        renderAuthPages();
        switchView("owner-auth", { replace: true });
        const titleEl = document.getElementById("accessRevokedTitle");
        const msgEl = document.getElementById("accessRevokedMessage");
        const m = document.getElementById("accessRevokedModal");
        if (titleEl) titleEl.textContent = title;
        if (msgEl) msgEl.textContent = message;
        if (m) { m.hidden = false; m.setAttribute("aria-hidden", "false"); }
        syncBodyModalLock();
      } finally {
        setTimeout(() => { forceSignOutInFlight = false; }, 1200);
      }
    };
    window.__dineflowRequestLogout = openLogoutModal;
    window.__dineflowForceSignOut = forceSignOutWithNotice;
    document.getElementById("ownerSignOutBtn").addEventListener("click", openLogoutModal);
    document.getElementById("customerSignOutBtn").addEventListener("click", openLogoutModal);
    document.getElementById("drawerLogoutBtn")?.addEventListener("click", openLogoutModal);
    document.getElementById("logoutCancelBtn")?.addEventListener("click", closeLogoutModal);
    document.getElementById("logoutConfirmBtn")?.addEventListener("click", performSignOut);
    document.getElementById("logoutConfirmModal")?.addEventListener("click", e => {
      if (e.target.id === "logoutConfirmModal") closeLogoutModal();
    });
    document.getElementById("accessRevokedOkBtn")?.addEventListener("click", closeAccessRevokedModal);
    document.getElementById("accessRevokedModal")?.addEventListener("click", e => {
      if (e.target.id === "accessRevokedModal") closeAccessRevokedModal();
    });

    document.getElementById("ownerRequestForm").addEventListener("submit", async e => {
      e.preventDefault();
      if (!currentUser) {
        showToast("Please sign in with Google first.", "error");
        return;
      }
      const restaurantName = document.getElementById("ownerReqRestName").value.trim();
      const note = document.getElementById("ownerReqNote").value.trim();
      if (!restaurantName) return;
      const btn = document.getElementById("ownerReqSubmitBtn");
      btn.disabled = true;
      btn.textContent = "Sending Request...";
      try {
        await submitOwnerRequest({ restaurantName, note }, myOwnerAccess.request);
        showToast("Permission request sent to the admin!", "success");
      } catch (err) {
        console.error(err);
        showToast(err?.message || "Could not send request. Please try again.", "error");
      } finally {
        btn.disabled = false;
        renderAuthPages();
      }
    });

    const saveLimitBtn = document.getElementById("saveAdminLimitBtn");
    if (saveLimitBtn) {
      saveLimitBtn.addEventListener("click", async () => {
        const input = document.getElementById("adminOwnerLimitInput");
        const val = Math.floor(Number(input?.value));
        if (!Number.isInteger(val) || val < 1 || val > 500) {
          showToast("Enter a whole number between 1 and 500.", "error");
          return;
        }
        saveLimitBtn.disabled = true;
        try {
          await updateMaxApprovedOwners(val);
          showToast(`Max approved owner seats set to ${val}.`, "success");
        } catch (err) {
          console.error(err);
          showToast(err?.message || "Could not update owner seat limit.", "error");
        } finally {
          saveLimitBtn.disabled = false;
        }
      });
    }

    const toggleReqsBtn = document.getElementById("toggleOwnerRequestsBtn");
    if (toggleReqsBtn) {
      toggleReqsBtn.addEventListener("click", async () => {
        const nextOpen = !appPublicSettings.allowOwnerRequests;
        toggleReqsBtn.disabled = true;
        try {
          await setOwnerRequestsOpen(nextOpen);
          showToast(nextOpen ? "New owner access requests opened." : "New owner access requests paused.", "success");
        } catch (err) {
          console.error(err);
          showToast(err?.message || "Could not update request setting.", "error");
        } finally {
          toggleReqsBtn.disabled = false;
        }
      });
    }

    document.getElementById("adminApprovalsSection").addEventListener("click", async e => {
      const approveBtn = e.target.closest("[data-approve-uid]");
      if (approveBtn) {
        const uid = approveBtn.dataset.approveUid;
        const reqDoc = adminRequests.find(r => r.userId === uid);
        if (!reqDoc) return;
        const activeCount = adminApproved.filter(a => a.userId !== ADMIN_UID && (a.status || "active") === "active").length;
        approveBtn.disabled = true;
        try {
          await approveOwnerRequest(reqDoc, { activeCount, maxAllowed: adminSettings.maxApprovedOwners || 25 });
          showToast(`Approved ${reqDoc.displayName} as a restaurant owner!`, "success");
        } catch (err) {
          console.error(err);
          showToast(err?.message || "Could not approve request.", "error");
        } finally {
          approveBtn.disabled = false;
        }
        return;
      }

      const rejectBtn = e.target.closest("[data-reject-uid]");
      if (rejectBtn) {
        const uid = rejectBtn.dataset.rejectUid;
        const reqDoc = adminRequests.find(r => r.userId === uid);
        rejectBtn.disabled = true;
        try {
          await rejectOwnerRequest(uid, reqDoc?.displayName || "");
          showToast("Request rejected.");
        } catch (err) {
          console.error(err);
          showToast("Could not reject request.", "error");
        } finally {
          rejectBtn.disabled = false;
        }
        return;
      }

      const suspendBtn = e.target.closest("[data-suspend-uid]");
      if (suspendBtn) {
        const uid = suspendBtn.dataset.suspendUid;
        const docItem = adminApproved.find(a => a.userId === uid);
        suspendBtn.disabled = true;
        try {
          await setApprovedOwnerStatus(uid, "suspended", docItem?.displayName || "");
          showToast("Owner suspended immediately.", "success");
        } catch (err) {
          console.error(err);
          showToast("Could not suspend owner.", "error");
        } finally {
          suspendBtn.disabled = false;
        }
        return;
      }

      const restoreBtn = e.target.closest("[data-restore-uid]");
      if (restoreBtn) {
        const uid = restoreBtn.dataset.restoreUid;
        const docItem = adminApproved.find(a => a.userId === uid);
        const activeCount = adminApproved.filter(a => a.userId !== ADMIN_UID && (a.status || "active") === "active").length;
        if (activeCount >= (adminSettings.maxApprovedOwners || 25)) {
          showToast(`Owner seat limit reached (${activeCount}/${adminSettings.maxApprovedOwners}). Raise the limit first.`, "error");
          return;
        }
        restoreBtn.disabled = true;
        try {
          await setApprovedOwnerStatus(uid, "active", docItem?.displayName || "");
          showToast("Owner access restored.", "success");
        } catch (err) {
          console.error(err);
          showToast("Could not restore owner.", "error");
        } finally {
          restoreBtn.disabled = false;
        }
        return;
      }

      const revokeBtn = e.target.closest("[data-revoke-uid]");
      if (revokeBtn) {
        const uid = revokeBtn.dataset.revokeUid;
        const docItem = adminApproved.find(a => a.userId === uid);
        const hasReq = adminRequests.some(r => r.userId === uid);
        revokeBtn.disabled = true;
        try {
          await revokeApprovedOwner(uid, hasReq, docItem?.displayName || "");
          showToast("Owner access revoked.");
        } catch (err) {
          console.error(err);
          showToast("Could not revoke access.", "error");
        } finally {
          revokeBtn.disabled = false;
        }
      }
    });

    document.getElementById("ownerPortalRestList").addEventListener("click", e => {
      const btn = e.target.closest("[data-portal-open-rest]");
      if (!btn) return;
      const rid = btn.dataset.portalOpenRest;
      switchOrCreateRestaurant(rid, "", true);
      attachActiveCloudListener();
      renderCloudStrip();
      renderAuthPages();
      switchView("insights");
    });
  }

  /* =========================== CLOUD SYNC & AUTH =========================== */

  function isEmbeddedFrame() {
    try {
      return window.self !== window.top;
    } catch (_) {
      return true;
    }
  }

  async function handleGoogleSignInClick(afterView = null) {
    try {
      authFallbackNeeded = false;
      await signInWithGoogle();
      showToast("Signed in with Google! Live cloud sync enabled.", "success");
      renderAuthPages();
      if (afterView) switchView(afterView);
    } catch (err) {
      const code = err?.code || "";
      console.warn("Google Sign-In error:", code, err?.message);
      if (
        isEmbeddedFrame() ||
        code === "auth/popup-blocked" ||
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request" ||
        code === "auth/unauthorized-domain"
      ) {
        authFallbackNeeded = true;
        renderCloudStrip();
        showToast("Pop-up sign-in blocked here — tap 'Open in Browser to Sign In'.", "error");
      } else {
        showToast("Google Sign-In failed. Check your connection and try again.", "error");
      }
    }
  }

  function formatLogActionLabel(action) {
    const map = {
      approve_owner: "Approved Owner",
      reject_owner: "Rejected Request",
      revoke_owner: "Revoked Access",
      suspend_owner: "Suspended Owner",
      restore_owner: "Restored Owner",
      update_owner_limit: "Updated Seat Limit",
      pause_requests: "Paused Requests",
      resume_requests: "Opened Requests"
    };
    return map[action] || String(action || "Action");
  }

  function renderAdminApprovals() {
    const section = document.getElementById("adminApprovalsSection");
    if (!section) return;
    const isAdminUser = isPrimaryAdminUser(currentUser);
    section.hidden = !isAdminUser;
    if (!isAdminUser) return;

    const others = adminApproved.filter(a => a.userId !== ADMIN_UID);
    const activeCount = others.filter(a => (a.status || "active") === "active").length;
    const maxAllowed = adminSettings.maxApprovedOwners || 25;

    const seatText = document.getElementById("adminSeatUsageText");
    if (seatText) seatText.textContent = `${activeCount} / ${maxAllowed} active`;
    const limitInput = document.getElementById("adminOwnerLimitInput");
    if (limitInput && document.activeElement !== limitInput) {
      limitInput.value = String(maxAllowed);
    }

    const reqStatusEl = document.getElementById("adminRequestsStatusLabel");
    const toggleReqsBtn = document.getElementById("toggleOwnerRequestsBtn");
    if (reqStatusEl) {
      reqStatusEl.textContent = appPublicSettings.allowOwnerRequests ? "Open" : "Paused (Admin Locked)";
    }
    if (toggleReqsBtn) {
      toggleReqsBtn.textContent = appPublicSettings.allowOwnerRequests ? "Pause Requests" : "Open Requests";
    }

    const pending = adminRequests.filter(r => r.status === "pending");
    const badge = document.getElementById("adminPendingCountBadge");
    if (badge) {
      badge.hidden = pending.length === 0;
      badge.textContent = String(pending.length);
    }

    const pendingEl = document.getElementById("adminPendingRequestsList");
    if (!pending.length) {
      pendingEl.innerHTML = `<p class="auth-note" style="text-align:left;margin:0;">No pending owner permission requests right now.</p>`;
    } else {
      pendingEl.innerHTML = pending.map(r => `
        <div class="admin-req-card">
          <div class="admin-req-meta">
            <strong>${escapeHtml(r.restaurantName)} · ${escapeHtml(r.displayName)}</strong>
            <span>${escapeHtml(r.email)}</span>
          </div>
          ${r.note ? `<div class="admin-req-note">${escapeHtml(r.note)}</div>` : ""}
          <div class="admin-req-actions">
            <button type="button" class="btn btn-sm btn-primary" data-approve-uid="${escapeHtml(r.userId)}">Approve Owner</button>
            <button type="button" class="btn-danger-ghost" data-reject-uid="${escapeHtml(r.userId)}">Reject</button>
          </div>
        </div>
      `).join("");
    }

    const approvedWrap = document.getElementById("adminApprovedOwnersWrap");
    const approvedList = document.getElementById("adminApprovedOwnersList");
    approvedWrap.hidden = others.length === 0;
    approvedList.innerHTML = others.map(a => {
      const isSusp = (a.status || "active") === "suspended";
      return `
      <div class="admin-req-card">
        <div class="admin-req-meta">
          <strong>${escapeHtml(a.displayName)}${a.restaurantName ? ` · ${escapeHtml(a.restaurantName)}` : ""} <span class="approval-status-pill ${isSusp ? "is-suspended" : "is-approved"}" style="margin-left:6px;padding:2px 7px;font-size:10px;">${isSusp ? "Suspended" : "Active"}</span></strong>
          <span>${escapeHtml(a.email)}</span>
        </div>
        <div class="admin-req-actions">
          ${isSusp
            ? `<button type="button" class="btn btn-sm btn-primary" data-restore-uid="${escapeHtml(a.userId)}">Restore</button>`
            : `<button type="button" class="btn btn-sm btn-secondary" data-suspend-uid="${escapeHtml(a.userId)}">Suspend</button>`}
          <button type="button" class="btn-danger-ghost" data-revoke-uid="${escapeHtml(a.userId)}">Revoke Access</button>
        </div>
      </div>`;
    }).join("");

    const logsWrap = document.getElementById("adminSecurityLogsWrap");
    const logsList = document.getElementById("adminSecurityLogsList");
    if (logsWrap && logsList) {
      logsWrap.hidden = adminSecurityLogs.length === 0;
      logsList.innerHTML = adminSecurityLogs.map(log => {
        const dt = log.createdAt ? new Date(log.createdAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "Just now";
        return `
          <div class="admin-log-item">
            <strong>${escapeHtml(formatLogActionLabel(log.action))}</strong>
            <span>${escapeHtml(log.detail || "")}</span>
            <time>${escapeHtml(dt)}</time>
          </div>`;
      }).join("");
    }
  }

  function renderAuthPages() {
    const rest = getActiveRestaurant();
    const custLead = document.getElementById("customerAuthLead");
    if (custLead) {
      custLead.textContent = rest.isEmpty || !rest.id
        ? "Scan a restaurant's QR code to view its menu and live star ratings from previous customers — then rate the dishes you tried in seconds."
        : `See live star averages from previous customers on ${rest.name}, and rate the dishes you tried in seconds.`;
    }

    const ownerOut = document.getElementById("ownerAuthSignedOut");
    const ownerIn = document.getElementById("ownerAuthSignedIn");
    const custOut = document.getElementById("customerAuthSignedOut");
    const custIn = document.getElementById("customerAuthSignedIn");
    const mobileTabLabel = document.getElementById("mobileAccountTabLabel");
    if (!ownerOut || !ownerIn || !custOut || !custIn) return;

    const modeCards = document.getElementById("dfModeCards");
    const custPanel = document.getElementById("dfCustomerModePanel");
    if (!currentUser) {
      if (modeCards) modeCards.hidden = false;
      if (window.__dineflowAccounts?.syncModeCards) {
        window.__dineflowAccounts.syncModeCards();
      } else {
        ownerOut.hidden = true;
        if (custPanel) custPanel.hidden = false;
      }
      ownerIn.hidden = true;
      custOut.hidden = false;
      custIn.hidden = true;
      if (mobileTabLabel) mobileTabLabel.textContent = "Login";
      return;
    }

    if (modeCards) modeCards.hidden = true;
    if (custPanel) custPanel.hidden = true;

    const displayName = currentUser.displayName || currentUser.email || "Account";
    const initial = displayName.trim()[0].toUpperCase();
    const email = currentUser.email || "";

    ownerOut.hidden = true;
    ownerIn.hidden = false;
    custOut.hidden = true;
    custIn.hidden = false;
    if (mobileTabLabel) mobileTabLabel.textContent = "Account";

    document.getElementById("ownerProfileName").textContent = displayName;
    document.getElementById("ownerProfileEmail").textContent = email;
    document.getElementById("ownerProfileAvatar").textContent = initial;

    document.getElementById("customerProfileName").textContent = displayName;
    document.getElementById("customerProfileEmail").textContent = email;
    document.getElementById("customerProfileAvatar").textContent = initial;

    const isAdminUser = isEffectiveAdmin();
    const isApproved = hasOwnerApproval();
    const isSuspended = Boolean(myOwnerAccess.isSuspended);
    const requestsOpen = appPublicSettings.allowOwnerRequests !== false;
    const req = myOwnerAccess.request;

    const badge = document.getElementById("ownerAccessBadge");
    const reqBox = document.getElementById("ownerAccessRequestBox");
    const approvedArea = document.getElementById("ownerApprovedArea");
    const reqTitle = document.getElementById("ownerReqTitle");
    const reqDesc = document.getElementById("ownerReqDesc");
    const reqSubmitBtn = document.getElementById("ownerReqSubmitBtn");

    reqSubmitBtn.disabled = false;
    if (isAdminUser) {
      badge.className = "approval-status-pill is-approved";
      badge.textContent = "Admin";
      reqBox.hidden = true;
      approvedArea.hidden = false;
    } else if (isSuspended) {
      badge.className = "approval-status-pill is-suspended";
      badge.textContent = "Suspended";
      reqBox.hidden = false;
      approvedArea.hidden = true;
      reqTitle.textContent = "Owner Access Suspended";
      reqDesc.textContent = "The platform admin has temporarily suspended your owner editing access. Contact the admin to restore it.";
      reqSubmitBtn.disabled = true;
      reqSubmitBtn.textContent = "Access Suspended";
    } else if (isApproved) {
      badge.className = "approval-status-pill is-approved";
      badge.textContent = "Approved";
      reqBox.hidden = true;
      approvedArea.hidden = false;
    } else if (req && req.status === "pending") {
      badge.className = "approval-status-pill is-pending";
      badge.textContent = "Pending";
      reqBox.hidden = false;
      approvedArea.hidden = true;
      reqTitle.textContent = "Waiting for Admin Approval";
      reqDesc.textContent = requestsOpen
        ? `Your request for "${req.restaurantName}" is pending approval from the app admin. You can update your details below.`
        : `Your request for "${req.restaurantName}" is pending. New updates are temporarily paused by the admin.`;
      document.getElementById("ownerReqRestName").value = req.restaurantName || "";
      document.getElementById("ownerReqNote").value = req.note || "";
      reqSubmitBtn.disabled = !requestsOpen;
      reqSubmitBtn.textContent = requestsOpen ? "Update Request" : "Requests Paused";
    } else if (req && req.status === "rejected") {
      badge.className = "approval-status-pill is-rejected";
      badge.textContent = "Not Approved";
      reqBox.hidden = false;
      approvedArea.hidden = true;
      reqTitle.textContent = "Request Not Approved Yet";
      reqDesc.textContent = requestsOpen
        ? "Your previous request was declined or revoked. You can update your details and request permission again."
        : "New owner access requests are currently paused by the platform admin.";
      document.getElementById("ownerReqRestName").value = req.restaurantName || "";
      document.getElementById("ownerReqNote").value = req.note || "";
      reqSubmitBtn.disabled = !requestsOpen;
      reqSubmitBtn.textContent = requestsOpen ? "Request Again" : "Requests Paused";
    } else {
      badge.className = "approval-status-pill";
      badge.textContent = myOwnerAccess.loaded ? "Needs Approval" : "Checking...";
      reqBox.hidden = false;
      approvedArea.hidden = true;
      reqTitle.textContent = requestsOpen ? "Request Owner Permission" : "Owner Requests Paused";
      reqDesc.textContent = requestsOpen
        ? "Ask the platform admin to approve your account so you can create and manage your own private restaurant."
        : "The platform admin has temporarily paused new owner access requests. Check back later.";
      reqSubmitBtn.disabled = !requestsOpen;
      reqSubmitBtn.textContent = requestsOpen ? "Request Owner Permission" : "Requests Paused";
    }

    const ownerMode = isCurrentUserOwner();
    document.getElementById("ownerGoInsightsBtn").hidden = !ownerMode;
    document.getElementById("ownerGoMenuBtn").hidden = !ownerMode;

    const listEl = document.getElementById("ownerPortalRestList");
    const ownedCloud = Object.values(cloudRestaurants)
      .filter(cr => cr.ownerId === currentUser.uid)
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    if (ownedCloud.length) {
      listEl.innerHTML = ownedCloud.map(cr => `
        <div class="auth-rest-item">
          <strong>${escapeHtml(cr.name)}</strong>
          <button type="button" class="btn btn-sm btn-secondary" data-portal-open-rest="${escapeHtml(cr.id)}">Open →</button>
        </div>
      `).join("");
    } else {
      listEl.innerHTML = `<p class="auth-note">No restaurants created yet. Tap below to create your first private restaurant.</p>`;
    }

    renderAdminApprovals();
  }

  function renderAuthButton() {
    const signInBtn = document.getElementById("googleSignInBtn");
    const userBtn = document.getElementById("authUserBtn");
    if (!currentUser) {
      signInBtn.hidden = false;
      userBtn.hidden = true;
      renderAuthPages();
      return;
    }
    signInBtn.hidden = true;
    userBtn.hidden = false;
    const label = currentUser.displayName || currentUser.email || "Account";
    document.getElementById("authUserName").textContent = label.split(" ")[0];
    document.getElementById("authAvatar").textContent = label.trim()[0].toUpperCase();
    renderAuthPages();
  }

  function renderCloudStrip() {
    const strip = document.getElementById("cloudStrip");
    const textEl = document.getElementById("cloudStripText");
    const actionsEl = document.getElementById("cloudStripActions");
    actionsEl.innerHTML = "";
    strip.className = "cloud-strip";

    if (authFallbackNeeded) {
      strip.hidden = false;
      strip.classList.add("is-error");
      textEl.textContent = "Sign-in pop-up was blocked in this preview.";
      const link = document.createElement("a");
      link.className = "cloud-strip-link";
      link.href = getStandaloneUrl();
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Open in Browser to Sign In";
      actionsEl.appendChild(link);
      return;
    }

    if (!currentUser) {
      strip.hidden = false;
      textEl.textContent = "Previewing local data — sign in with Google to sync diner ratings across phones in real time.";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-sm btn-primary";
      btn.textContent = "Sign in with Google";
      btn.addEventListener("click", handleGoogleSignInClick);
      actionsEl.appendChild(btn);
      return;
    }

    const rest = getActiveRestaurant();
    if (rest.isEmpty || !rest.id) {
      strip.hidden = false;
      textEl.textContent = hasOwnerApproval()
        ? `Signed in as ${currentUser.displayName || currentUser.email} — create your private restaurant or scan a QR code.`
        : `Signed in as ${currentUser.displayName || currentUser.email} — scan a restaurant QR code or request owner access.`;
      const actionBtn = document.createElement("button");
      actionBtn.type = "button";
      actionBtn.className = "btn btn-sm btn-secondary";
      actionBtn.textContent = hasOwnerApproval() ? "Owner Portal" : "Request Owner Access";
      actionBtn.addEventListener("click", () => switchView("owner-auth"));
      actionsEl.appendChild(actionBtn);
      return;
    }

    const cloudRest = cloudRestaurants[rest.id];
    if (!cloudRest) {
      strip.hidden = false;
      if (!hasOwnerApproval() || unsubPublicMenu) {
        textEl.textContent = `Customer view · ${rest.name}`;
        return;
      }
      textEl.textContent = `Signed in as ${currentUser.displayName || currentUser.email}. "${rest.name}" is only on this device right now.`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-sm btn-primary";
      btn.textContent = "Publish to Cloud";
      btn.addEventListener("click", async () => {
        try {
          btn.disabled = true;
          btn.textContent = "Publishing...";
          const published = await publishStarterRestaurant(rest.id, rest.name, rest.foods, true);
          if (published) cloudRestaurants[rest.id] = published;
          attachActiveCloudListener();
          renderHeaderAndBadges();
          renderMenu();
          showToast(`"${rest.name}" is now live in Firestore! Share the QR link with diners.`, "success");
        } catch (err) {
          console.error(err);
          showToast(err?.message || "Could not publish restaurant. Try again.", "error");
        } finally {
          renderCloudStrip();
        }
      });
      actionsEl.appendChild(btn);
      return;
    }

    strip.hidden = false;
    strip.classList.add("is-live");
    if (cloudRest.ownerId === currentUser.uid) {
      const revCount = rest.reviews?.length || 0;
      textEl.textContent = `Owner view · ${rest.name} (${revCount} review${revCount === 1 ? "" : "s"})`;
      const insightsBtn = document.createElement("button");
      insightsBtn.type = "button";
      insightsBtn.className = "btn btn-sm btn-primary";
      insightsBtn.textContent = "View Insights";
      insightsBtn.addEventListener("click", () => switchView("insights"));
      actionsEl.appendChild(insightsBtn);

      const ownedCount = Object.values(cloudRestaurants).filter(r => r.ownerId === currentUser.uid).length;
      if (ownedCount > 1) {
        const switchBtn = document.createElement("button");
        switchBtn.type = "button";
        switchBtn.className = "btn btn-sm btn-secondary";
        switchBtn.textContent = "Switch";
        switchBtn.addEventListener("click", () => switchView("qr"));
        actionsEl.appendChild(switchBtn);
      }
    } else {
      textEl.textContent = `Private feedback mode · ${rest.name}`;
    }
  }

  function stopNutritionListener() {
    if (unsubNutrition) {
      unsubNutrition();
      unsubNutrition = null;
    }
  }

  function attachNutritionListener(restId, isOwner) {
    stopNutritionListener();
    if (!restId) {
      restaurantNutrition = {};
      return;
    }
    unsubNutrition = subscribeRestaurantNutrition(
      restId,
      currentUser,
      Boolean(isOwner && currentUser),
      map => {
        restaurantNutrition = map || {};
        renderMenu();
        if (isCurrentUserOwner() && activeView === "menu") renderMenuManager();
        if (activeNutritionDishId && isModalVisible("nutritionModal")) renderNutritionModal();
        if (modalDishId && isModalVisible("ratingModal")) {
          const rest = getActiveRestaurant();
          const f = rest.foods.find(x => x.id === modalDishId) || allPublicDishesList.find(x => x.id === modalDishId);
          if (f) renderRatingNutritionStrip(f);
        }
      },
      err => console.warn("Nutrition listener warning:", err?.code || err)
    );
  }

  function stopPublicMenuListener() {
    if (unsubPublicMenu) {
      unsubPublicMenu();
      unsubPublicMenu = null;
    }
    stopNutritionListener();
  }

  function attachPublicMenuListener() {
    stopPublicMenuListener();
    const restId = getActiveRestaurant().id;
    attachNutritionListener(restId, false);
    unsubPublicMenu = subscribePublicMenu(
      restId,
      cloudRest => {
        if (!cloudRest) return;
        cloudRestaurants[cloudRest.id] = cloudRest;
        const rest = state.restaurants[restId] || {
          id: restId,
          name: cloudRest.name,
          isDemoSeeded: false,
          foods: [],
          reviews: [],
          statuses: {}
        };
        rest.name = cloudRest.name;
        rest.ownerId = cloudRest.ownerId;
        rest.isPublic = cloudRest.isPublic;
        rest.upiId = cloudRest.upiId || "";
        rest.upiPayeeName = cloudRest.upiPayeeName || "";
        if (!isCurrentUserOwner(restId)) rest.reviews = [];
        state.restaurants[restId] = rest;
        activeCloudSynced = true;
        renderHeaderAndBadges();
        renderCloudStrip();
      },
      dishes => {
        if (!cloudRestaurants[restId] && !dishes.length) return;
        const rest = state.restaurants[restId] || {
          id: restId,
          name: getActiveRestaurant().name,
          isDemoSeeded: false,
          foods: [],
          reviews: [],
          statuses: {}
        };
        rest.foods = dishes.sort((a, b) => a.name.localeCompare(b.name));
        if (!isCurrentUserOwner(restId)) rest.reviews = [];
        state.restaurants[restId] = rest;
        renderHeaderAndBadges();
        renderMenu();
      },
      err => {
        console.warn("Public menu listener error:", err?.code || err);
      }
    );
  }

  function stopOrderListeners() {
    if (unsubOwnerOrders) {
      unsubOwnerOrders();
      unsubOwnerOrders = null;
    }
    if (unsubCustomerOrders) {
      unsubCustomerOrders();
      unsubCustomerOrders = null;
    }
  }

  function attachActiveCloudListener() {
    stopPublicMenuListener();
    stopOrderListeners();
    stopNutritionListener();
    if (unsubActiveData) {
      unsubActiveData();
      unsubActiveData = null;
    }
    activeCloudSynced = false;

    const restId = getActiveRestaurant().id;
    if (!restId) return;

    if (!currentUser) {
      ownerOrders = [];
      customerOrders = [];
      updateOrderBadges();
      attachPublicMenuListener();
      return;
    }

    // Customer's own orders for this restaurant (strictly scoped to customerId == currentUser.uid)
    let custOrdersInitialized = false;
    let knownPaidIds = new Set();
    let knownClaimedIds = new Set();
    unsubCustomerOrders = subscribeCustomerOrders(
      restId,
      currentUser,
      list => {
        if (custOrdersInitialized) {
          list.forEach(o => {
            if (isOrderPaid(o) && !knownPaidIds.has(o.id)) {
              showToast(
                `Payment confirmed (${formatPaymentMethodLabel(o.paymentMethod)}) for Table ${o.table}!`,
                "success",
                "View Order",
                () => openMyOrdersModal()
              );
            } else if (normalizePaymentStatus(o) === "unpaid" && knownClaimedIds.has(o.id) && o.status !== "cancelled") {
              showToast(
                `Couldn't match your UPI UTR for Table ${o.table}. Please check & resubmit.`,
                "error",
                "Retry UTR",
                () => openPayModal(null, o.id)
              );
            }
          });
        }
        knownPaidIds = new Set(list.filter(o => isOrderPaid(o)).map(o => o.id));
        knownClaimedIds = new Set(list.filter(o => isOrderClaimed(o)).map(o => o.id));
        custOrdersInitialized = true;
        customerOrders = list;
        updateOrderBadges();
        if (!document.getElementById("myOrdersModal").hidden) renderMyOrdersList();
        if (activePayOrder) {
          const updatedPay = customerOrders.find(o => o.id === activePayOrder.id);
          if (updatedPay && isOrderPaid(updatedPay) && !isOrderPaid(activePayOrder)) {
            activePayOrder = updatedPay;
            stopPayRazorpayPolling();
            const cap = document.getElementById("payPayeeNameText");
            const note = document.getElementById("payRazorpayStatusNote");
            if (cap) cap.textContent = formatPaymentBadgeText(updatedPay);
            if (note) {
              note.hidden = false;
              note.style.color = "#38C98A";
              note.textContent = updatedPay.razorpayPaymentId
                ? `Payment confirmed! Razorpay ID: ${updatedPay.razorpayPaymentId}`
                : "Payment confirmed!";
            }
            showToast("Payment confirmed! Marked as PAID (UPI).", "success");
          }
        }
        const payModalEl = document.getElementById("payModal");
        const payConfigEl = document.getElementById("payConfiguredWrap");
        if (payModalEl && !payModalEl.hidden && payConfigEl && !payConfigEl.hidden) {
          renderPayUtrSection();
        }
      },
      err => {
        console.warn("Customer orders listener warning:", err?.code || err);
      }
    );

    const cloudRest = cloudRestaurants[restId];
    if (!cloudRest) {
      ownerOrders = [];
      updateOrderBadges();
      attachPublicMenuListener();
      return;
    }

    activeCloudSynced = true;
    reviewsNotifInitialized = false;
    knownReviewIds = new Set();
    reviewsBaselineMs = notifSessionStartMs - 15000;
    ordersBaselineMs = notifSessionStartMs - 15000;
    const isOwner = cloudRest.ownerId === currentUser.uid;
    attachNutritionListener(restId, isOwner);

    if (isOwner) {
      let ordersInitialized = false;
      let knownPendingIds = new Set();
      let knownClaimedKeys = new Set();
      unsubOwnerOrders = subscribeOwnerOrders(
        restId,
        currentUser,
        list => {
          const pendingNow = list.filter(o => o.status === "pending");
          const claimedNow = list.filter(o => isOrderClaimed(o));
          const claimedKeysNow = claimedNow.map(o => `${o.id}:${o.upiRef || ""}`);
          if (ordersInitialized) {
            const newOrders = pendingNow.filter(o =>
              !knownPendingIds.has(o.id)
              && !hasSeenNotifKey("orders", o.id)
              && (o.createdAt || 0) >= ordersBaselineMs
            );
            newOrders.forEach(newOrder => {
              const items = Array.isArray(newOrder.items) ? newOrder.items : [];
              const itemCount = items.reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
              const foodMap = new Map((state.restaurants[restId]?.foods || []).map(f => [f.id, f]));
              let verifiedTotal = 0;
              let hasUnverified = false;
              items.forEach(it => {
                const dish = foodMap.get(it.dishId);
                if (dish) verifiedTotal += (Number(dish.price) || 0) * (Number(it.qty) || 1);
                else hasUnverified = true;
              });
              const who = newOrder.customerName ? ` (${newOrder.customerName})` : "";
              const totalText = hasUnverified ? `₹${Math.round(verifiedTotal)}+ (verify)` : `₹${Math.round(verifiedTotal)}`;
              const body = `${itemCount} item${itemCount === 1 ? "" : "s"} · ${totalText}${who}`;
              const pushed = pushNotification({
                type: "order",
                title: `New Order · Table ${newOrder.table}`,
                body,
                view: "orders",
                tag: `foodrate-order-${newOrder.id}`
              });
              if (pushed) {
                showToast(`New order from Table ${newOrder.table}!`, "success", "View Orders", () => switchView("orders"));
              }
            });

            const newClaims = claimedNow.filter(o => {
              const k = `${o.id}:${o.upiRef || ""}`;
              return !knownClaimedKeys.has(k) && !hasSeenNotifKey("upiClaims", k);
            });
            newClaims.forEach(claimedOrder => {
              const refText = claimedOrder.upiRef ? formatUtrDisplay(claimedOrder.upiRef) : "No UTR";
              const totalAmt = computeOrderDisplayTotal(claimedOrder);
              const pushed = pushNotification({
                type: "payment",
                title: `UPI Payment Claimed · Table ${claimedOrder.table}`,
                body: `UTR ${refText} · ₹${totalAmt} — verify & confirm Paid in 1 tap`,
                view: "orders",
                tag: `foodrate-upi-${claimedOrder.id}-${claimedOrder.upiRef || "ref"}`
              });
              if (pushed) {
                showToast(
                  `UPI payment claimed · Table ${claimedOrder.table} (${maskUpiRef(claimedOrder.upiRef)})`,
                  "info",
                  "Verify",
                  () => switchView("orders")
                );
              }
            });
          }
          const allOrderIds = pendingNow.map(o => o.id);
          knownPendingIds = new Set(allOrderIds);
          knownClaimedKeys = new Set(claimedKeysNow);
          markSeenNotifKeys("orders", allOrderIds);
          markSeenNotifKeys("upiClaims", claimedKeysNow);
          ordersInitialized = true;
          ownerOrders = list;
          updateOrderBadges();
          if (activeView === "orders") renderOrdersView();
          if (activeBillOrder) {
            const billModalEl = document.getElementById("billModal");
            if (billModalEl && !billModalEl.hidden) {
              const updatedOrder = list.find(o => o.id === activeBillOrder.id);
              if (updatedOrder) openBillModal(updatedOrder);
            }
          }
        },
        err => {
          console.warn("Owner orders listener warning:", err?.code || err);
        }
      );
    } else {
      ownerOrders = [];
    }

    unsubActiveData = subscribeRestaurantData(
      restId,
      currentUser,
      isOwner,
      dishes => {
        const rest = state.restaurants[restId] || {
          id: restId,
          name: cloudRest.name,
          isDemoSeeded: false,
          foods: [],
          reviews: [],
          statuses: {}
        };
        rest.name = cloudRest.name;
        rest.ownerId = cloudRest.ownerId;
        rest.isPublic = cloudRest.isPublic;
        rest.upiId = cloudRest.upiId || "";
        rest.upiPayeeName = cloudRest.upiPayeeName || "";
        rest.foods = dishes.sort((a, b) => a.name.localeCompare(b.name));
        rest.statuses = {};
        dishes.forEach(d => { rest.statuses[d.id] = d.status || "open"; });
        state.restaurants[restId] = rest;
        saveState();
        renderHeaderAndBadges();
        renderMenu();
        renderCloudStrip();
        if (isCurrentUserOwner() && activeView === "insights") renderInsights();
        if (isCurrentUserOwner() && activeView === "orders") renderOrdersView();
        if (isCurrentUserOwner() && activeView === "menu") renderMenuManager();
      },
      reviews => {
        const rest = state.restaurants[restId];
        if (!rest) return;
        if (isOwner) {
          const sorted = reviews.sort((a, b) => b.createdAt - a.createdAt);
          if (reviewsNotifInitialized) {
            const foodMap = new Map((rest.foods || []).map(f => [f.id, f]));
            const newReviews = sorted.filter(r =>
              !knownReviewIds.has(r.id)
              && !hasSeenNotifKey("reviews", r.id)
              && (r.createdAt || 0) >= reviewsBaselineMs
            );
            newReviews.slice(0, 5).forEach(r => {
              const dishName = foodMap.get(r.dishId)?.name || "Dish";
              const who = r.reviewerName || "Diner";
              const tablePart = r.table ? ` · Table ${r.table}` : "";
              const commentPart = r.comment ? ` — "${r.comment.slice(0, 70)}"` : "";
              const pushed = pushNotification({
                type: "review",
                title: `New ${r.stars}★ Rating · ${dishName}`,
                body: `${who}${tablePart}${commentPart}`,
                view: "insights",
                tag: `foodrate-review-${r.id}`
              });
              if (pushed) {
                showToast(`New ${r.stars}★ rating on ${dishName}!`, "success", "View Insights", () => switchView("insights"));
              }
            });
          }
          const allReviewIds = sorted.map(r => r.id);
          knownReviewIds = new Set(allReviewIds);
          markSeenNotifKeys("reviews", allReviewIds);
          reviewsNotifInitialized = true;
          rest.reviews = sorted;
          saveState();
        } else {
          rest.reviews = [];
        }
        renderHeaderAndBadges();
        renderMenu();
        renderCloudStrip();
        if (isCurrentUserOwner() && activeView === "insights") renderInsights();
      },
      err => {
        console.warn("Realtime listener error:", err);
        const strip = document.getElementById("cloudStrip");
        const textEl = document.getElementById("cloudStripText");
        if (strip && textEl) {
          strip.hidden = false;
          strip.className = "cloud-strip is-error";
          textEl.textContent = `Could not load live reviews (${err?.code || "connection error"}). Please refresh.`;
        }
        showToast("Could not load live data from cloud. Tap refresh.", "error");
      }
    );
  }

  function initCloudAuth() {
    onAuthChange(user => {
      currentUser = user || null;
      if (unsubRestaurants) {
        unsubRestaurants();
        unsubRestaurants = null;
      }
      if (unsubActiveData) {
        unsubActiveData();
        unsubActiveData = null;
      }
      stopOrderListeners();
      stopNutritionListener();
      restaurantNutrition = {};
      nutritionFailedIds.clear();
      if (unsubMyAccess) {
        unsubMyAccess();
        unsubMyAccess = null;
      }
      if (unsubAdminApprovals) {
        unsubAdminApprovals();
        unsubAdminApprovals = null;
      }
      if (unsubPublicSettings) {
        unsubPublicSettings();
        unsubPublicSettings = null;
      }
      if (unsubAdminSecurity) {
        unsubAdminSecurity();
        unsubAdminSecurity = null;
      }
      if (unsubUserFavorites) {
        unsubUserFavorites();
        unsubUserFavorites = null;
      }
      if (unsubMyReviews) {
        unsubMyReviews();
        unsubMyReviews = null;
      }
      if (unsubAdminReports) {
        unsubAdminReports();
        unsubAdminReports = null;
      }
      stopPublicMenuListener();
      cloudRestaurants = {};
      myOwnerAccess = { isAdmin: false, isApproved: false, isSuspended: false, request: null, loaded: false };
      hadActiveOwnerAccess = false;
      initialOwnerForceLogoutAt = null;
      appPublicSettings = { allowOwnerRequests: true };
      adminSettings = { maxApprovedOwners: 25 };
      adminSecurityLogs = [];
      adminRequests = [];
      adminApproved = [];
      adminReports = [];
      userFavorites = [];
      mySubmittedReviews = [];
      ownerOrders = [];
      customerOrders = [];
      activeCloudSynced = false;
      reviewsNotifInitialized = false;
      knownReviewIds = new Set();
      adminReqNotifInitialized = false;
      knownPendingReqKeys = new Set();
      loadNotifPrefs();
      loadNotifications();
      if (currentUser) syncWebPushSubscription().catch(() => {});
      else { webPushActive = false; webPushEndpoint = ""; }

      renderAuthButton();
      renderHeaderAndBadges();
      renderMenu();
      updateFavBadges();
      if (activeView === "favorites") renderFavoritesView();
      if (activeView === "customer-auth") renderMyReviewsSection();
      updateNotifBell();
      applyAppModeUi();

      if (!currentUser) {
        if (qrCustomerLocked && getActiveRestaurant().id) {
          attachPublicMenuListener();
        } else if (activeView !== "qr") {
          switchView("owner-auth", { replace: true });
        }
        renderCloudStrip();
        return;
      }

      if (isEffectiveAdmin() && !qrCustomerLocked && activeView === "owner-auth") {
        switchView("admin-hub", { replace: true });
      }

      authFallbackNeeded = false;

      // Subscribe to user's private favorites / wishlist / must-try list
      unsubUserFavorites = subscribeUserFavorites(
        currentUser,
        list => {
          userFavorites = list;
          updateFavBadges();
          updateSaveActiveRestButton();
          if (activeView === "favorites") renderFavoritesView();
          if (activeView === "discover") renderDiscoverView();
          if (activeView === "rate") renderMenu();
        },
        err => console.warn("Favorites listener warning:", err?.code || err)
      );

      // Subscribe to user's own submitted reviews (edit/delete own private or public reviews)
      unsubMyReviews = subscribeMyReviews(
        currentUser,
        list => {
          mySubmittedReviews = list;
          if (activeView === "customer-auth") renderMyReviewsSection();
        },
        err => console.warn("My reviews listener warning:", err?.code || err)
      );

      // Subscribe to public app security flag (whether new owner requests are open)
      unsubPublicSettings = subscribeAppPublicSettings(
        currentUser,
        settings => {
          appPublicSettings = settings;
          renderAuthPages();
          renderAdminApprovals();
        },
        err => {
          console.warn("Public settings listener warning:", err?.code || err);
        }
      );

      // Subscribe to this user's own owner-permission status (live <1s auto-signout on Admin suspend/revoke/remote logout)
      unsubMyAccess = subscribeMyOwnerAccess(
        currentUser,
        accessState => {
          myOwnerAccess = accessState;
          if (!isEffectiveAdmin() && accessState.loaded) {
            if (accessState.isSuspended) {
              const isRev = Boolean(accessState.revokedByAdmin);
              window.__dineflowForceSignOut?.(
                isRev ? "Access Revoked" : "Access Suspended",
                isRev
                  ? "Your owner access has been revoked by Admin. Please contact the platform Admin to restore access."
                  : "Your access has been suspended by Admin. Your restaurant and menu remain saved safely until Admin reactivates your account."
              );
              return;
            }
            if (hadActiveOwnerAccess && !accessState.isApproved) {
              window.__dineflowForceSignOut?.(
                "Access Revoked",
                "Your owner access has been revoked by Admin. Please contact the platform Admin to restore access."
              );
              return;
            }
            if (
              initialOwnerForceLogoutAt !== null &&
              accessState.forceLogoutAt &&
              accessState.forceLogoutAt !== initialOwnerForceLogoutAt
            ) {
              window.__dineflowForceSignOut?.(
                "Session Ended",
                "You were logged out remotely from all devices by Admin. Please sign in again."
              );
              return;
            }
            if (initialOwnerForceLogoutAt === null) {
              initialOwnerForceLogoutAt = accessState.forceLogoutAt || "";
            }
            if (accessState.isApproved && !accessState.isSuspended) {
              hadActiveOwnerAccess = true;
            }
          }
          renderAuthPages();
          if (activeView === "qr") renderQrView();
        },
        err => {
          console.warn("Owner access listener warning:", err?.code || err);
        }
      );

      // Admin-only owner approvals, security controls & moderation reports
      if (isPrimaryAdminUser(currentUser)) {
        unsubAdminReports = subscribeAdminReports(
          currentUser,
          list => {
            adminReports = list;
            renderAdminReportsQueue();
          },
          err => console.warn("Admin reports listener warning:", err?.code || err)
        );

        unsubAdminSecurity = subscribeAdminSecurityControls(
          currentUser,
          ({ maxApprovedOwners, logs }) => {
            adminSettings = { maxApprovedOwners };
            adminSecurityLogs = logs;
            renderAdminApprovals();
          },
          err => {
            console.warn("Admin security controls warning:", err?.code || err);
          }
        );

        accessBaselineMs = notifSessionStartMs - 15000;
        unsubAdminApprovals = subscribeAdminOwnerRequests(
          currentUser,
          ({ requests, approved }) => {
            const pendingReqs = requests.filter(r => r.status === "pending");
            const allReqKeys = pendingReqs.map(r => `${r.userId}:${r.updatedAt || r.createdAt || ""}`);
            if (adminReqNotifInitialized) {
              const newlyPending = pendingReqs.filter(r => {
                const key = `${r.userId}:${r.updatedAt || r.createdAt || ""}`;
                return !knownPendingReqKeys.has(key)
                  && !hasSeenNotifKey("access", key)
                  && (r.updatedAt || r.createdAt || 0) >= accessBaselineMs;
              });
              newlyPending.slice(0, 5).forEach(r => {
                const who = r.displayName || r.email || "User";
                const restLabel = r.restaurantName ? ` for "${r.restaurantName}"` : "";
                const pushed = pushNotification({
                  type: "access",
                  title: "New Owner Access Request",
                  body: `${who} (${r.email || "email"}) requested access${restLabel}.`,
                  view: "owner-auth",
                  tag: `foodrate-access-${r.userId}-${r.updatedAt || r.createdAt || ""}`
                });
                if (pushed) {
                  showToast(`New owner request from ${who}!`, "success", "Review", () => switchView("owner-auth"));
                }
              });
            }
            knownPendingReqKeys = new Set(allReqKeys);
            markSeenNotifKeys("access", allReqKeys);
            adminReqNotifInitialized = true;
            adminRequests = requests;
            adminApproved = approved;
            renderAdminApprovals();
            updateNotifBell();
          },
          err => {
            console.warn("Admin approvals listener warning:", err?.code || err);
          }
        );
      }

      // Strict per-owner restaurant list
      unsubRestaurants = subscribeRestaurants(
        currentUser,
        list => {
          const nextMap = {};
          list.forEach(r => {
            nextMap[r.id] = r;
            if (!state.restaurants[r.id]) {
              state.restaurants[r.id] = {
                id: r.id,
                name: r.name,
                ownerId: r.ownerId,
                isPublic: r.isPublic,
                upiId: r.upiId || "",
                upiPayeeName: r.upiPayeeName || "",
                isDemoSeeded: false,
                foods: [],
                reviews: [],
                statuses: {}
              };
            } else {
              state.restaurants[r.id].name = r.name;
              state.restaurants[r.id].ownerId = r.ownerId;
              state.restaurants[r.id].isPublic = r.isPublic;
              state.restaurants[r.id].upiId = r.upiId || "";
              state.restaurants[r.id].upiPayeeName = r.upiPayeeName || "";
            }
          });
          cloudRestaurants = nextMap;

          // If no restaurant is connected yet and this owner has their own restaurants, select the first one
          const activeId = getActiveRestaurant().id;
          if (!activeId && list.length > 0) {
            state.activeRestaurantId = list[0].id;
            saveState();
          }
          updateNotifBell();
          if (pendingNotifView && list.length > 0) {
            const target = pendingNotifView;
            pendingNotifView = "";
            setTimeout(() => handleNotifViewJump(target), 0);
          }

          const resolvedId = getActiveRestaurant().id;
          if (resolvedId) {
            if (cloudRestaurants[resolvedId]) {
              if (!unsubActiveData) attachActiveCloudListener();
            } else if (!unsubPublicMenu || !unsubCustomerOrders) {
              attachActiveCloudListener();
            }
          }

          renderHeaderAndBadges();
          renderMenu();
          renderCloudStrip();
          if (activeView === "qr") renderQrView();
          renderAuthPages();
        },
        err => {
          console.warn("Restaurant subscription error:", err);
        }
      );

      renderCloudStrip();
    });
  }

  /* =========================== PWA & OFFLINE =========================== */

  let deferredInstallPrompt = null;
  const INSTALL_DISMISSED_KEY = "restaurantRate_installDismissed";

  function isStandaloneMode() {
    return window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
  }

  function isIosSafari() {
    const ua = window.navigator.userAgent || "";
    const isIos = /iphone|ipad|ipod/i.test(ua);
    const isSafari = /safari/i.test(ua) && !/crios|fxios|edgios|chrome/i.test(ua);
    return isIos && isSafari;
  }

  function hideInstallUi() {
    const headerBtn = document.getElementById("pwaInstallBtn");
    const banner = document.getElementById("pwaInstallBanner");
    if (headerBtn) headerBtn.hidden = true;
    if (banner) banner.hidden = true;
  }

  async function triggerInstallPrompt() {
    if (!deferredInstallPrompt) return;
    const promptEvent = deferredInstallPrompt;
    deferredInstallPrompt = null;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice && choice.outcome === "accepted") {
        hideInstallUi();
        showToast("Installing DineFlow to your home screen!", "success");
      } else {
        const headerBtn = document.getElementById("pwaInstallBtn");
        if (headerBtn) headerBtn.hidden = true;
      }
    } catch (err) {
      console.warn("Install prompt error:", err);
    }
  }

  function initPwa() {
    const headerBtn = document.getElementById("pwaInstallBtn");
    const banner = document.getElementById("pwaInstallBanner");
    const bannerText = document.getElementById("pwaInstallBannerText");
    const bannerInstallBtn = document.getElementById("pwaBannerInstallBtn");
    const bannerDismissBtn = document.getElementById("pwaBannerDismissBtn");

    if (isStandaloneMode()) {
      hideInstallUi();
    } else {
      window.addEventListener("beforeinstallprompt", e => {
        e.preventDefault();
        deferredInstallPrompt = e;
        if (headerBtn) headerBtn.hidden = false;
        const dismissed = sessionStorage.getItem(INSTALL_DISMISSED_KEY) === "1";
        if (!dismissed && banner) {
          if (bannerText) {
            bannerText.textContent = "Install for quick access, offline support, and full-screen mode.";
          }
          if (bannerInstallBtn) bannerInstallBtn.hidden = false;
          banner.hidden = false;
        }
      });

      window.addEventListener("appinstalled", () => {
        deferredInstallPrompt = null;
        hideInstallUi();
        showToast("DineFlow installed! Find it on your home screen.", "success");
      });

      // Friendly iOS Safari hint (Safari doesn't fire beforeinstallprompt)
      if (isIosSafari() && sessionStorage.getItem(INSTALL_DISMISSED_KEY) !== "1" && banner) {
        if (bannerText) {
          bannerText.textContent = "Tap Share (↑) then \"Add to Home Screen\" to install on iPhone.";
        }
        if (bannerInstallBtn) bannerInstallBtn.hidden = true;
        banner.hidden = false;
      }
    }

    if (headerBtn) headerBtn.addEventListener("click", triggerInstallPrompt);
    if (bannerInstallBtn) bannerInstallBtn.addEventListener("click", triggerInstallPrompt);
    if (bannerDismissBtn) {
      bannerDismissBtn.addEventListener("click", () => {
        sessionStorage.setItem(INSTALL_DISMISSED_KEY, "1");
        if (banner) banner.hidden = true;
      });
    }

    window.addEventListener("offline", () => {
      showToast("You're offline — cached menu stays viewable until you reconnect.", "error");
    });
    window.addEventListener("online", () => {
      showToast("Back online!", "success");
    });

    if ("serviceWorker" in navigator) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let reloading = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (hadController && !reloading) {
          reloading = true;
          window.location.reload();
        }
      });
      const registerSw = () => {
        navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
          .then(registration => {
            registration.update().catch(() => {});
            registration.addEventListener("updatefound", () => {
              const newWorker = registration.installing;
              if (!newWorker) return;
              newWorker.addEventListener("statechange", () => {
                if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                  openAppUpdateModal({
                    kind: "web",
                    key: `sw:${Date.now()}`,
                    versionLabel: "New Update",
                    releaseNotes: "A fresh version of DineFlow was just downloaded in the background. Tap Refresh & Update to apply it immediately.",
                    forceUpdate: false
                  });
                }
              });
            });
          })
          .catch(err => {
            console.warn("Service worker registration failed:", err);
          });
      };
      if (document.readyState === "complete") {
        registerSw();
      } else {
        window.addEventListener("load", registerSw, { once: true });
      }
    }
  }

  /* =========================== v32 PLATFORM FEATURES =========================== */

  function applyTheme(theme) {
    const mode = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", mode);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", mode === "light" ? "#F5F7FA" : "#0B0D10");
    try { localStorage.setItem(THEME_KEY, mode); } catch (_) {}
  }

  function initThemeToggle() {
    let saved = "dark";
    try { saved = localStorage.getItem(THEME_KEY) || "dark"; } catch (_) {}
    applyTheme(saved);
    const btn = document.getElementById("themeToggleBtn");
    if (btn) {
      btn.addEventListener("click", () => {
        const cur = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
        const next = cur === "light" ? "dark" : "light";
        applyTheme(next);
        showToast(`Switched to ${next === "light" ? "Light" : "Obsidian Dark"} theme.`, "info");
      });
    }
  }

  function haversineKm(lat1, lng1, lat2, lng2) {
    const toRad = d => (d * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function compressImageToDataUrl(file, maxDim = 900, quality = 0.72) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\/(jpeg|jpg|png|webp)$/i.test(file.type || "")) {
        reject(new Error("Please pick a JPG, PNG, or WebP image."));
        return;
      }
      if (file.size > 12 * 1024 * 1024) {
        reject(new Error("Image is too large (max 12 MB before compression)."));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read image file."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Invalid image file."));
        img.onload = () => {
          let { width, height } = img;
          const scale = Math.min(1, maxDim / Math.max(width || 1, height || 1));
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          let dataUrl = canvas.toDataURL("image/webp", quality);
          if (!dataUrl.startsWith("data:image/webp") || dataUrl.length > 185000) {
            dataUrl = canvas.toDataURL("image/jpeg", quality);
          }
          if (dataUrl.length > 190000) {
            dataUrl = canvas.toDataURL("image/jpeg", 0.52);
          }
          if (dataUrl.length > 194000) {
            reject(new Error("Photo stayed too large after compression. Try a smaller image."));
            return;
          }
          resolve(dataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function renderReviewPhotosPreview() {
    const box = document.getElementById("reviewPhotosPreview");
    if (!box) return;
    if (!draftReviewPhotos.length) {
      box.innerHTML = "";
      return;
    }
    box.innerHTML = draftReviewPhotos.map((src, idx) => `
      <div class="review-photo-thumb">
        <img src="${escapeHtml(safeImageUrl(src) || src)}" alt="Selected review photo ${idx + 1}">
        <button type="button" class="review-photo-remove" data-remove-review-photo="${idx}" aria-label="Remove photo ${idx + 1}">&times;</button>
      </div>`).join("");
  }

  function detectSuspiciousReview(review, allReviews) {
    if (!review || !Array.isArray(allReviews)) return "";
    const txt = String(review.comment || "").trim().toLowerCase();
    if (txt.length >= 18) {
      const dupCount = allReviews.filter(r => r.id !== review.id && String(r.comment || "").trim().toLowerCase() === txt).length;
      if (dupCount >= 1) return "Duplicate text";
    }
    const burst = allReviews.filter(r =>
      r.id !== review.id
      && r.dishId === review.dishId
      && Math.abs((r.createdAt || 0) - (review.createdAt || 0)) < 120000
      && r.stars === review.stars
    ).length;
    if (burst >= 2) return "Rapid burst";
    return "";
  }

  /* ---- Favorites & Wishlist ---- */

  function isDishSavedInList(dishId, list = "wishlist") {
    const targetId = makeFavoriteId("dish", dishId, list);
    return userFavorites.some(f => f.id === targetId);
  }

  function isRestSaved(restId) {
    const targetId = makeFavoriteId("restaurant", restId, "favorites");
    return userFavorites.some(f => f.id === targetId);
  }

  function updateFavBadges() {
    const total = userFavorites.length;
    ["desktopFavBadge", "mobileFavBadge", "drawerFavBadge"].forEach(id => {
      const badge = document.getElementById(id);
      if (!badge) return;
      badge.textContent = String(total);
      badge.hidden = total === 0;
    });
    const restCount = userFavorites.filter(f => f.list === "favorites").length;
    const wishCount = userFavorites.filter(f => f.list === "wishlist").length;
    const mustCount = userFavorites.filter(f => f.list === "must-try").length;
    const setText = (id, n) => { const el = document.getElementById(id); if (el) el.textContent = n ? `(${n})` : ""; };
    setText("favCountRestaurants", restCount);
    setText("favCountWishlist", wishCount);
    setText("favCountMustTry", mustCount);
  }

  function updateSaveActiveRestButton() {
    const btn = document.getElementById("saveActiveRestFavBtn");
    if (!btn) return;
    const rest = getActiveRestaurant();
    const saved = Boolean(rest && rest.id && isRestSaved(rest.id));
    btn.classList.toggle("is-saved", saved);
    btn.setAttribute("aria-pressed", saved ? "true" : "false");
    btn.textContent = saved ? "♥ Saved" : "♡ Save";
  }

  async function ensureSignedInForAction(reasonText) {
    if (currentUser) return currentUser;
    try {
      const signed = await signInWithGoogle();
      if (signed) currentUser = signed;
      return signed || null;
    } catch (_) {
      showToast(reasonText || "Please sign in with Google to continue.", "info");
      return null;
    }
  }

  async function toggleFavoriteRestaurant(restObj) {
    if (!restObj || !restObj.id) return;
    const u = await ensureSignedInForAction("Sign in with Google to save restaurants to Favorites.");
    if (!u) return;
    const favId = makeFavoriteId("restaurant", restObj.id, "favorites");
    try {
      if (userFavorites.some(f => f.id === favId)) {
        await removeFavorite(favId);
        showToast(`Removed ${restObj.name} from Favorites.`, "info");
      } else {
        await saveFavorite({
          targetType: "restaurant",
          targetId: restObj.id,
          restaurantId: restObj.id,
          list: "favorites",
          title: restObj.name || restObj.id,
          subtitle: [restObj.cuisine, restObj.city].filter(Boolean).join(" · "),
          image: restObj.coverImage || "",
          price: 0
        });
        showToast(`Saved ${restObj.name} to Favorites!`, "success");
      }
    } catch (err) {
      showToast(err?.message || "Could not update favorites.", "error");
    }
  }

  async function toggleFavoriteDish(dishObj, list = "wishlist") {
    if (!dishObj || !dishObj.id) return;
    const u = await ensureSignedInForAction("Sign in with Google to save dishes.");
    if (!u) return;
    const favId = makeFavoriteId("dish", dishObj.id, list);
    try {
      if (userFavorites.some(f => f.id === favId)) {
        await removeFavorite(favId);
        showToast(`Removed ${dishObj.name} from ${list === "must-try" ? "Must Try" : "Wishlist"}.`, "info");
      } else {
        const restName = publicRestaurantsList.find(r => r.id === dishObj.restaurantId)?.name
          || getActiveRestaurant().name || "";
        await saveFavorite({
          targetType: "dish",
          targetId: dishObj.id,
          restaurantId: dishObj.restaurantId || getActiveRestaurant().id,
          list,
          title: dishObj.name || "Dish",
          subtitle: [dishObj.category, restName].filter(Boolean).join(" · "),
          image: dishObj.image || "",
          price: Number(dishObj.price) || 0
        });
        showToast(`Added ${dishObj.name} to ${list === "must-try" ? "Must Try" : "Wishlist"}!`, "success");
      }
    } catch (err) {
      showToast(err?.message || "Could not update saved dishes.", "error");
    }
  }

  function renderFavoritesView() {
    const outBox = document.getElementById("favSignedOutNotice");
    const contentWrap = document.getElementById("favContentWrap");
    const grid = document.getElementById("favoritesGrid");
    if (!grid) return;
    if (!currentUser) {
      if (outBox) outBox.hidden = false;
      if (contentWrap) contentWrap.hidden = true;
      return;
    }
    if (outBox) outBox.hidden = true;
    if (contentWrap) contentWrap.hidden = false;
    updateFavBadges();
    const list = userFavorites.filter(f => f.list === activeFavTab);
    if (!list.length) {
      const label = activeFavTab === "favorites" ? "restaurants" : (activeFavTab === "must-try" ? "Must Try picks" : "Wishlist dishes");
      grid.innerHTML = `<div class="empty-state"><strong>No saved ${escapeHtml(label)} yet</strong>Explore menus or Discover to tap the heart/star button and save items here.</div>`;
      return;
    }
    grid.innerHTML = list.map(f => {
      const imgSrc = safeImageUrl(f.image);
      const mediaHtml = imgSrc
        ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(f.title)}" loading="lazy">`
        : `<div class="discover-card-placeholder">${escapeHtml((f.title || "D").slice(0, 1).toUpperCase())}</div>`;
      return `
        <article class="discover-card">
          <div class="discover-card-media">
            ${mediaHtml}
            <button type="button" class="fav-heart-btn is-saved" data-remove-fav="${escapeHtml(f.id)}" aria-label="Remove ${escapeHtml(f.title)}">♥</button>
          </div>
          <div class="discover-card-body">
            <div class="discover-card-top">
              <strong class="discover-card-title">${escapeHtml(f.title)}</strong>
              ${f.price ? `<span class="rating-pill-sm">₹${Number(f.price)}</span>` : ""}
            </div>
            ${f.subtitle ? `<span class="discover-card-meta">${escapeHtml(f.subtitle)}</span>` : ""}
            <div class="discover-card-actions">
              <button type="button" class="btn btn-sm btn-primary" data-open-public-rest="${escapeHtml(f.restaurantId)}">Open Menu →</button>
              <button type="button" class="btn btn-sm btn-ghost" data-remove-fav="${escapeHtml(f.id)}">Remove</button>
            </div>
          </div>
        </article>`;
    }).join("");
  }

  /* ---- Public Photo Gallery & My Reviews ---- */

  function refreshPublicGalleryListener() {
    if (unsubPublicGallery) {
      unsubPublicGallery();
      unsubPublicGallery = null;
    }
    const restId = getActiveRestaurant().id;
    if (!restId) {
      publicGalleryReviews = [];
      renderPublicGallerySection();
      return;
    }
    unsubPublicGallery = subscribePublicGalleryReviews(
      restId,
      list => {
        publicGalleryReviews = list;
        renderPublicGallerySection();
      },
      () => {
        publicGalleryReviews = [];
        renderPublicGallerySection();
      }
    );
  }

  function renderPublicGallerySection() {
    const section = document.getElementById("publicGallerySection");
    const grid = document.getElementById("publicGalleryGrid");
    const countEl = document.getElementById("publicGalleryCount");
    if (!section || !grid) return;
    if (!publicGalleryReviews.length) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    if (countEl) countEl.textContent = `(${publicGalleryReviews.length})`;
    const rest = getActiveRestaurant();
    const foodMap = new Map(rest.foods.map(f => [f.id, f]));
    grid.innerHTML = publicGalleryReviews.map(r => {
      const dishName = foodMap.get(r.dishId)?.name || "Dish";
      const photos = Array.isArray(r.photos) ? r.photos : [];
      const photosHtml = photos.length
        ? `<div class="review-photos-strip">${photos.map(p => {
            const src = safeImageUrl(p);
            return src ? `<img src="${escapeHtml(src)}" alt="Diner photo of ${escapeHtml(dishName)}" loading="lazy">` : "";
          }).join("")}</div>`
        : "";
      const helpfulList = Array.isArray(r.helpfulBy) ? r.helpfulBy : [];
      const hasVoted = currentUser && helpfulList.includes(currentUser.uid);
      const isMine = currentUser && r.authorId === currentUser.uid;
      return `
        <article class="gallery-card">
          <div class="discover-card-top">
            <div>
              <strong>${escapeHtml(dishName)}</strong>
              <div class="review-byline">${escapeHtml(r.reviewerName || "Diner")} · ${formatRelativeTime(r.createdAt)}</div>
            </div>
            <span class="rating-pill-sm">${Number(r.stars) || 0}★</span>
          </div>
          ${r.verifiedOrder ? `<div><span class="verified-badge">✓ Verified Order</span></div>` : ""}
          ${photosHtml}
          ${r.comment ? `<p class="review-comment" style="margin:0;">“${escapeHtml(r.comment)}”</p>` : ""}
          ${r.ownerReply ? `<div class="owner-reply-box"><strong>Owner:</strong> ${escapeHtml(r.ownerReply)}</div>` : ""}
          <div class="gallery-actions">
            ${!isMine ? `<button type="button" class="btn btn-sm ${hasVoted ? "btn-primary" : "btn-secondary"}" data-helpful-review="${escapeHtml(r.id)}">👍 Helpful (${Number(r.helpfulCount) || helpfulList.length})</button>` : `<span class="review-byline">Your review</span>`}
            <button type="button" class="btn btn-sm btn-ghost" data-report-review="${escapeHtml(r.id)}" data-report-rest="${escapeHtml(r.restaurantId)}">Report</button>
          </div>
        </article>`;
    }).join("");
  }

  function renderMyReviewsSection() {
    const section = document.getElementById("myReviewsSection");
    const listEl = document.getElementById("myReviewsList");
    const countEl = document.getElementById("myReviewsCount");
    if (!section || !listEl) return;
    if (!currentUser) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    if (countEl) countEl.textContent = `${mySubmittedReviews.length} review${mySubmittedReviews.length === 1 ? "" : "s"}`;
    if (!mySubmittedReviews.length) {
      listEl.innerHTML = `<div class="empty-state"><strong>No reviews yet</strong>Rate any dish you tried to view, edit, or delete your feedback here.</div>`;
      return;
    }
    listEl.innerHTML = mySubmittedReviews.map(r => {
      const restName = publicRestaurantsList.find(x => x.id === r.restaurantId)?.name
        || cloudRestaurants[r.restaurantId]?.name
        || r.restaurantId;
      const dishObj = allPublicDishesList.find(d => d.id === r.dishId);
      const dishName = dishObj?.name || "Dish";
      const photos = Array.isArray(r.photos) ? r.photos : [];
      const photosHtml = photos.length
        ? `<div class="review-photos-strip">${photos.map(p => {
            const src = safeImageUrl(p);
            return src ? `<img src="${escapeHtml(src)}" alt="Your photo" loading="lazy">` : "";
          }).join("")}</div>`
        : "";
      return `
        <article class="my-review-card">
          <div class="discover-card-top">
            <div>
              <strong>${escapeHtml(dishName)}</strong>
              <div class="review-byline">${escapeHtml(restName)} · ${formatRelativeTime(r.updatedAt || r.createdAt)}</div>
            </div>
            <span class="rating-pill-sm">${Number(r.stars) || 0}★</span>
          </div>
          ${r.verifiedOrder ? `<div><span class="verified-badge">✓ Verified Order</span></div>` : ""}
          ${photosHtml}
          ${r.comment ? `<p class="review-comment" style="margin:0;">“${escapeHtml(r.comment)}”</p>` : ""}
          ${r.ownerReply ? `<div class="owner-reply-box"><strong>Owner replied:</strong> ${escapeHtml(r.ownerReply)}</div>` : ""}
          <div class="gallery-actions">
            <button type="button" class="btn btn-sm btn-secondary" data-edit-my-review="${escapeHtml(r.id)}">Edit Review</button>
            <button type="button" class="btn-danger-ghost" data-delete-my-review="${escapeHtml(r.id)}">Delete</button>
          </div>
        </article>`;
    }).join("");
  }

  /* ---- Report Modal & Admin Moderation Queue ---- */

  function openReportModal(reviewId, restaurantId) {
    if (!currentUser) {
      ensureSignedInForAction("Sign in with Google to report a review.");
      return;
    }
    document.getElementById("reportReviewId").value = reviewId || "";
    document.getElementById("reportRestaurantId").value = restaurantId || "";
    document.getElementById("reportReasonSelect").value = "inappropriate_photo";
    document.getElementById("reportDetailInput").value = "";
    const modal = document.getElementById("reportModal");
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    syncBodyModalLock();
    pushModalHistory("reportModal");
  }

  function closeReportModal(opts) {
    const modal = document.getElementById("reportModal");
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    syncBodyModalLock();
    popModalHistoryIfTop("reportModal", opts);
  }

  function renderAdminReportsQueue() {
    const wrap = document.getElementById("adminReportsWrap");
    const listEl = document.getElementById("adminReportsList");
    const badge = document.getElementById("adminOpenReportsBadge");
    if (!wrap || !listEl) return;
    if (!isPrimaryAdminUser(currentUser)) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    const openCount = adminReports.filter(r => r.status === "open").length;
    if (badge) {
      badge.textContent = String(openCount);
      badge.hidden = openCount === 0;
    }
    if (!adminReports.length) {
      listEl.innerHTML = `<p class="auth-note" style="text-align:left;">No moderation reports submitted.</p>`;
      return;
    }
    listEl.innerHTML = adminReports.slice(0, 25).map(rep => `
      <div class="admin-req-item">
        <div class="admin-req-copy">
          <strong>${escapeHtml(rep.reason.replace(/_/g, " "))} · <span class="approval-status-pill">${escapeHtml(rep.status)}</span></strong>
          <span>Restaurant: ${escapeHtml(rep.restaurantId)} · Review: ${escapeHtml(rep.reviewId)}</span>
          ${rep.detail ? `<span>“${escapeHtml(rep.detail)}”</span>` : ""}
        </div>
        ${rep.status === "open" ? `
        <div class="admin-req-actions">
          <button type="button" class="btn btn-sm btn-danger" data-admin-delete-reported="${escapeHtml(rep.id)}">Delete Review</button>
          <button type="button" class="btn btn-sm btn-secondary" data-admin-resolve-report="${escapeHtml(rep.id)}" data-status="resolved">Resolve</button>
          <button type="button" class="btn btn-sm btn-ghost" data-admin-resolve-report="${escapeHtml(rep.id)}" data-status="dismissed">Dismiss</button>
        </div>` : ""}
      </div>`).join("");
  }

  /* ---- Smart Restaurant Finder, Rankings & AI Recommendations ---- */

  function getDiscoveryEnrichedData() {
    const dishesByRest = new Map();
    let totalRatingSum = 0;
    let totalRatingCount = 0;
    allPublicDishesList.forEach(d => {
      if (!dishesByRest.has(d.restaurantId)) dishesByRest.set(d.restaurantId, []);
      dishesByRest.get(d.restaurantId).push(d);
      const c = Number(d.ratingCount) || 0;
      const s = Number(d.ratingSum) || 0;
      if (c > 0 && s >= c) {
        totalRatingCount += c;
        totalRatingSum += s;
      }
    });
    const globalMean = totalRatingCount > 0 ? totalRatingSum / totalRatingCount : 4.0;
    const minVotes = 3;

    const rests = publicRestaurantsList.map(r => {
      const rDishes = dishesByRest.get(r.id) || [];
      let count = 0;
      let sum = 0;
      let hasVeg = false;
      let hasNonVeg = false;
      rDishes.forEach(d => {
        const dc = Number(d.ratingCount) || 0;
        const ds = Number(d.ratingSum) || 0;
        if (dc > 0 && ds >= dc) { count += dc; sum += ds; }
        if (d.diet === "veg") hasVeg = true;
        if (d.diet === "non-veg") hasNonVeg = true;
      });
      const avg = count > 0 ? sum / count : 0;
      const bayes = count > 0 ? ((count * avg) + (minVotes * globalMean)) / (count + minVotes) : 0;
      const daysOld = Math.max(1, (Date.now() - (r.updatedAt || r.createdAt || Date.now())) / 86400000);
      const trendScore = (count * 2 + bayes * 3) / Math.pow(daysOld + 2, 0.35);
      const distKm = (userLocation && r.location && Number.isFinite(Number(r.location.lat)) && Number.isFinite(Number(r.location.lng)))
        ? haversineKm(userLocation.lat, userLocation.lng, Number(r.location.lat), Number(r.location.lng))
        : null;
      return {
        ...r,
        dishes: rDishes,
        reviewCount: count,
        avgRating: count > 0 ? avg : null,
        bayesScore: bayes,
        trendScore,
        hasVeg,
        hasNonVeg,
        distKm
      };
    });

    return { rests, dishesByRest, globalMean };
  }

  function loadRecentSearches() {
    try {
      const raw = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || "[]");
      return Array.isArray(raw) ? raw.filter(Boolean).slice(0, 6) : [];
    } catch (_) {
      return [];
    }
  }

  function saveRecentSearch(q) {
    const clean = String(q || "").trim().slice(0, 40);
    if (clean.length < 2) return;
    const prev = loadRecentSearches().filter(item => item.toLowerCase() !== clean.toLowerCase());
    try { localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify([clean, ...prev].slice(0, 6))); } catch (_) {}
    renderRecentSearches();
  }

  function renderRecentSearches() {
    const row = document.getElementById("recentSearchesRow");
    if (!row) return;
    const recents = loadRecentSearches();
    if (!recents.length) { row.hidden = true; return; }
    row.hidden = false;
    row.innerHTML = `<span class="finder-suggestion-meta">Recent:</span>` +
      recents.map(q => `<button type="button" class="recent-chip" data-recent-search="${escapeHtml(q)}">${escapeHtml(q)}</button>`).join("");
  }

  function renderRestaurantCardHtml(r, badgeText = "") {
    const imgSrc = safeImageUrl(r.coverImage || (r.dishes?.[0]?.image || ""));
    const mediaHtml = imgSrc
      ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(r.name)}" loading="lazy">`
      : `<div class="discover-card-placeholder">${escapeHtml((r.name || "R").slice(0, 1).toUpperCase())}</div>`;
    const saved = isRestSaved(r.id);
    const metaBits = [
      r.cuisine || "",
      r.priceRange || "",
      r.city || "",
      r.distKm !== null && r.distKm !== undefined ? `${r.distKm.toFixed(1)} km` : ""
    ].filter(Boolean).join(" · ");
    const mapsDirUrl = (r.location && Number.isFinite(Number(r.location.lat)) && Number.isFinite(Number(r.location.lng)))
      ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${r.location.lat},${r.location.lng}`)}`
      : "";
    return `
      <article class="discover-card">
        <div class="discover-card-media">
          ${mediaHtml}
          ${badgeText ? `<span class="rank-badge">${escapeHtml(badgeText)}</span>` : ""}
          <button type="button" class="fav-heart-btn ${saved ? "is-saved" : ""}" data-toggle-fav-rest="${escapeHtml(r.id)}" aria-label="${saved ? "Unsave" : "Save"} ${escapeHtml(r.name)}">${saved ? "♥" : "♡"}</button>
        </div>
        <div class="discover-card-body">
          <div class="discover-card-top">
            <strong class="discover-card-title">${escapeHtml(r.name)}</strong>
            <span class="rating-pill-sm">★ ${r.avgRating !== null && r.avgRating !== undefined ? r.avgRating.toFixed(1) : "New"}${r.reviewCount ? ` (${r.reviewCount})` : ""}</span>
          </div>
          ${metaBits ? `<span class="discover-card-meta">${escapeHtml(metaBits)}</span>` : ""}
          ${r.description ? `<p class="discover-card-desc">${escapeHtml(r.description)}</p>` : ""}
          <div class="discover-card-actions">
            <button type="button" class="btn btn-sm btn-primary" data-open-public-rest="${escapeHtml(r.id)}">View Menu &amp; Rate</button>
            ${mapsDirUrl ? `<a class="btn btn-sm btn-ghost" href="${escapeHtml(mapsDirUrl)}" target="_blank" rel="noopener noreferrer">Directions</a>` : ""}
          </div>
          ${isPrimaryAdminUser(currentUser) ? `
          <div class="discover-admin-actions">
            ${mapsDirUrl ? `<button type="button" class="btn btn-sm btn-ghost" data-admin-remove-map-pin="${escapeHtml(r.id)}">Remove from Map</button>` : ""}
            <button type="button" class="btn btn-sm btn-danger" data-admin-hide-rest="${escapeHtml(r.id)}">Remove from Discover &amp; Map</button>
          </div>` : ""}
        </div>
      </article>`;
  }

  function renderDiscoverView() {
    const { rests } = getDiscoveryEnrichedData();
    const cuisineSel = document.getElementById("finderCuisineSelect");
    if (cuisineSel) {
      const prev = cuisineSel.value || "all";
      const cuisines = Array.from(new Set(rests.map(r => r.cuisine).filter(Boolean))).sort();
      cuisineSel.innerHTML = `<option value="all">All cuisines</option>` + cuisines.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
      cuisineSel.value = cuisines.includes(prev) ? prev : "all";
    }
    renderRecentSearches();

    const q = (document.getElementById("finderSearchInput")?.value || "").trim().toLowerCase();
    const cuisine = document.getElementById("finderCuisineSelect")?.value || "all";
    const price = document.getElementById("finderPriceSelect")?.value || "all";
    const minRating = Number(document.getElementById("finderRatingSelect")?.value || 0);
    const diet = document.getElementById("finderDietSelect")?.value || "all";
    const maxDist = Number(document.getElementById("finderDistanceSelect")?.value || 0);
    const sortBy = document.getElementById("finderSortSelect")?.value || "rating";

    let filtered = rests.filter(r => {
      if (q) {
        const hay = [
          r.name, r.cuisine, r.city, r.address, r.description,
          ...r.dishes.map(d => `${d.name} ${d.category}`)
        ].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (cuisine !== "all" && (r.cuisine || "") !== cuisine) return false;
      if (price !== "all" && (r.priceRange || "") !== price) return false;
      if (minRating > 0 && (r.avgRating === null || r.avgRating < minRating)) return false;
      if (diet === "veg" && !r.hasVeg) return false;
      if (diet === "non-veg" && !r.hasNonVeg) return false;
      if (maxDist > 0 && (r.distKm === null || r.distKm > maxDist)) return false;
      return true;
    });

    filtered.sort((a, b) => {
      if (sortBy === "nearest") return (a.distKm ?? 999999) - (b.distKm ?? 999999);
      if (sortBy === "trending") return b.trendScore - a.trendScore;
      if (sortBy === "popular") return b.reviewCount - a.reviewCount;
      if (sortBy === "newest") return (b.createdAt || 0) - (a.createdAt || 0);
      return b.bayesScore - a.bayesScore || b.reviewCount - a.reviewCount;
    });

    const countEl = document.getElementById("finderResultsCount");
    if (countEl) countEl.textContent = `(${filtered.length})`;
    const grid = document.getElementById("finderResultsGrid");
    if (grid) {
      grid.innerHTML = filtered.length
        ? filtered.map(r => renderRestaurantCardHtml(r)).join("")
        : `<div class="empty-state"><strong>No matching public restaurants</strong>${rests.length ? "Try clearing one or more filters above." : "Public restaurants published by approved owners appear here automatically."}</div>`;
    }

    renderDiscoveryRankings(rests);
    if (!document.getElementById("aiRecsGrid")?.children.length && allPublicDishesList.length) {
      runFoodRecommendations({ silent: true });
    }
  }

  function renderFinderSuggestions() {
    const input = document.getElementById("finderSearchInput");
    const box = document.getElementById("finderSuggestions");
    if (!input || !box) return;
    const q = input.value.trim().toLowerCase();
    if (q.length < 1) { box.hidden = true; return; }
    const hits = [];
    publicRestaurantsList.forEach(r => {
      if ((r.name || "").toLowerCase().includes(q) || (r.cuisine || "").toLowerCase().includes(q) || (r.city || "").toLowerCase().includes(q)) {
        hits.push({ label: r.name, meta: [r.cuisine, r.city].filter(Boolean).join(" · ") || "Restaurant", query: r.name });
      }
    });
    allPublicDishesList.forEach(d => {
      if ((d.name || "").toLowerCase().includes(q) || (d.category || "").toLowerCase().includes(q)) {
        hits.push({ label: d.name, meta: `${d.category} · Dish`, query: d.name });
      }
    });
    const unique = hits.slice(0, 6);
    if (!unique.length) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = unique.map(h => `
      <button type="button" class="finder-suggestion-item" data-pick-suggestion="${escapeHtml(h.query)}">
        <span>${escapeHtml(h.label)}</span>
        <span class="finder-suggestion-meta">${escapeHtml(h.meta)}</span>
      </button>`).join("");
  }

  function renderDiscoveryRankings(enrichedRests) {
    const grid = document.getElementById("discoveryRankGrid");
    if (!grid) return;
    if (!enrichedRests.length && !allPublicDishesList.length) {
      grid.innerHTML = `<div class="empty-state"><strong>No live rankings yet</strong>Rankings update automatically from real public restaurants and customer reviews.</div>`;
      return;
    }

    if (activeRankTab === "popular-dishes") {
      const restMap = new Map(enrichedRests.map(r => [r.id, r]));
      const ranked = [...allPublicDishesList]
        .filter(d => restMap.has(d.restaurantId))
        .map(d => {
          const c = Number(d.ratingCount) || 0;
          const s = Number(d.ratingSum) || 0;
          return { ...d, count: c, avg: c > 0 ? s / c : null, restName: restMap.get(d.restaurantId)?.name || "" };
        })
        .sort((a, b) => b.count - a.count || (b.avg || 0) - (a.avg || 0))
        .slice(0, 12);
      grid.innerHTML = ranked.map((d, i) => `
        <article class="discover-card">
          <div class="discover-card-media">
            ${safeImageUrl(d.image) ? `<img src="${escapeHtml(safeImageUrl(d.image))}" alt="${escapeHtml(d.name)}" loading="lazy">` : `<div class="discover-card-placeholder">${escapeHtml((d.name || "D").slice(0, 1).toUpperCase())}</div>`}
            <span class="rank-badge">#${i + 1}</span>
          </div>
          <div class="discover-card-body">
            <div class="discover-card-top">
              <strong class="discover-card-title">${escapeHtml(d.name)}</strong>
              <span class="rating-pill-sm">★ ${d.avg !== null ? d.avg.toFixed(1) : "New"}${d.count ? ` (${d.count})` : ""}</span>
            </div>
            <span class="discover-card-meta">${escapeHtml(d.restName)} · ${escapeHtml(d.category)} · ₹${Number(d.price) || 0}</span>
            <div class="discover-card-actions">
              <button type="button" class="btn btn-sm btn-primary" data-open-public-rest="${escapeHtml(d.restaurantId)}">Open Restaurant</button>
            </div>
          </div>
        </article>`).join("");
      return;
    }

    if (activeRankTab === "by-cuisine" || activeRankTab === "by-city" || activeRankTab === "categories") {
      const groupMap = new Map();
      if (activeRankTab === "categories") {
        allPublicDishesList.forEach(d => {
          const key = d.category || "Other";
          const g = groupMap.get(key) || { label: key, count: 0, reviews: 0, sum: 0 };
          g.count++;
          const c = Number(d.ratingCount) || 0;
          g.reviews += c;
          g.sum += Number(d.ratingSum) || 0;
          groupMap.set(key, g);
        });
      } else {
        enrichedRests.forEach(r => {
          const key = activeRankTab === "by-cuisine" ? (r.cuisine || "Unspecified") : (r.city || "Unspecified");
          const g = groupMap.get(key) || { label: key, count: 0, reviews: 0, sum: 0 };
          g.count++;
          g.reviews += r.reviewCount;
          if (r.avgRating !== null) g.sum += r.avgRating * r.reviewCount;
          groupMap.set(key, g);
        });
      }
      const rows = Array.from(groupMap.values()).sort((a, b) => b.reviews - a.reviews || b.count - a.count);
      grid.innerHTML = rows.map((g, i) => `
        <article class="discover-card">
          <div class="discover-card-body">
            <div class="discover-card-top">
              <strong class="discover-card-title">#${i + 1} ${escapeHtml(g.label)}</strong>
              <span class="rating-pill-sm">★ ${g.reviews > 0 ? (g.sum / g.reviews).toFixed(1) : "New"}</span>
            </div>
            <span class="discover-card-meta">${g.count} ${activeRankTab === "categories" ? "dish" : "restaurant"}${g.count === 1 ? "" : "s"} · ${g.reviews} total ratings</span>
          </div>
        </article>`).join("");
      return;
    }

    const sorted = [...enrichedRests].sort((a, b) => {
      if (activeRankTab === "trending") return b.trendScore - a.trendScore;
      if (activeRankTab === "most-reviewed") return b.reviewCount - a.reviewCount;
      if (activeRankTab === "newest") return (b.createdAt || 0) - (a.createdAt || 0);
      return b.bayesScore - a.bayesScore || b.reviewCount - a.reviewCount;
    }).slice(0, 12);

    grid.innerHTML = sorted.map((r, i) => renderRestaurantCardHtml(r, `#${i + 1}`)).join("");
  }

  async function refreshAiStatus() {
    try {
      const res = await fetch("/api/ai-status");
      if (res.ok) aiStatus = await res.json();
    } catch (_) {
      aiStatus = { aiConfigured: false, engine: "fallback" };
    }
    const badge = document.getElementById("aiEngineBadge");
    if (badge) {
      if (aiStatus.aiConfigured) {
        badge.textContent = "Gemini AI Enabled";
        badge.classList.add("is-gemini");
      } else {
        badge.textContent = "Smart Rule Engine (Fallback)";
        badge.classList.remove("is-gemini");
      }
    }
  }

  async function runFoodRecommendations(opts = {}) {
    const grid = document.getElementById("aiRecsGrid");
    if (!grid) return;
    const budget = Number(document.getElementById("aiBudgetSelect")?.value || 0);
    const cuisine = (document.getElementById("aiCuisineInput")?.value || "").trim();
    const restMap = new Map(publicRestaurantsList.map(r => [r.id, r]));

    const candidates = allPublicDishesList
      .filter(d => restMap.has(d.restaurantId))
      .map(d => {
        const c = Number(d.ratingCount) || 0;
        const s = Number(d.ratingSum) || 0;
        return {
          id: d.id,
          restaurantId: d.restaurantId,
          restaurantName: restMap.get(d.restaurantId)?.name || "",
          cuisine: restMap.get(d.restaurantId)?.cuisine || "",
          name: d.name,
          category: d.category,
          price: Number(d.price) || 0,
          diet: d.diet,
          avgRating: c > 0 ? Number((s / c).toFixed(2)) : 0,
          reviewCount: c
        };
      });

    if (!candidates.length) {
      if (!opts.silent) grid.innerHTML = `<div class="empty-state"><strong>No dishes available yet</strong>Once public menus load, personalized picks appear here.</div>`;
      return;
    }

    const favNames = userFavorites.map(f => f.title).slice(0, 10);
    const ratedHigh = mySubmittedReviews.filter(r => r.stars >= 4).map(r => r.dishId).slice(0, 10);
    if (!opts.silent) {
      grid.innerHTML = `<div class="empty-state">Finding best picks for your mood...</div>`;
    }

    try {
      const res = await fetch("/api/recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mood: activeAiMood, budget, cuisine, candidates, favNames, ratedHigh })
      });
      const data = await res.json();
      const badge = document.getElementById("aiEngineBadge");
      if (badge) {
        if (data.engine === "gemini") {
          badge.textContent = "Gemini AI";
          badge.classList.add("is-gemini");
        } else {
          badge.textContent = "Smart Rule Engine (Fallback)";
          badge.classList.remove("is-gemini");
        }
      }
      const picks = Array.isArray(data.recommendations) ? data.recommendations : [];
      if (!picks.length) {
        grid.innerHTML = `<div class="empty-state"><strong>No matches for this budget/mood</strong>Try increasing the budget or switching moods.</div>`;
        return;
      }
      grid.innerHTML = picks.map(p => `
        <article class="ai-rec-card">
          <div class="discover-card-top">
            <strong>${escapeHtml(p.name)}</strong>
            <span class="rating-pill-sm">₹${Number(p.price) || 0}</span>
          </div>
          <span class="discover-card-meta">${escapeHtml(p.restaurantName || "")} · ${escapeHtml(p.category || "")}${p.avgRating ? ` · ★ ${Number(p.avgRating).toFixed(1)}` : ""}</span>
          <p class="ai-rec-reason">${escapeHtml(p.reason || "Recommended based on your mood and live dish ratings.")}</p>
          <button type="button" class="btn btn-sm btn-secondary" data-open-public-rest="${escapeHtml(p.restaurantId)}">Open Menu</button>
        </article>`).join("");
    } catch (_) {
      grid.innerHTML = `<div class="empty-state"><strong>Could not reach recommendation service</strong>Please check your connection and try again.</div>`;
    }
  }

  /* ---- Nearby Restaurants Map (Google Maps JS API Loader v2) ---- */

  function showMapError(msg) {
    gmapErrorMsg = String(msg || "");
    const banner = document.getElementById("mapErrorBanner");
    if (!banner) return;
    if (!gmapErrorMsg) {
      banner.hidden = true;
      banner.textContent = "";
      return;
    }
    banner.hidden = false;
    banner.textContent = gmapErrorMsg;
  }

  async function ensureGoogleMapLoaded() {
    if (gmapLoaded && gmapInstance) return gmapInstance;
    const canvas = document.getElementById("nearbyMapCanvas");
    if (!canvas) return null;

    let cfg = null;
    try {
      const res = await fetch("/api/maps-config");
      if (res.ok) cfg = await res.json();
    } catch (_) {}

    if (!cfg || !cfg.apiKey) {
      showMapError("Interactive Google Map is not configured yet (missing GOOGLE_MAPS_CLIENT_KEY). Showing the nearby restaurant list below instead.");
      return null;
    }

    try {
      window.gm_authFailure = () => {
        showMapError("Google Maps rejected the API key or HTTP referrer restriction. Please verify GOOGLE_MAPS_CLIENT_KEY referrer settings in Cloud Console.");
      };
      const { setOptions, importLibrary } = await import("/vendor/js-api-loader/index.js");
      setOptions({
        key: cfg.apiKey,
        v: "weekly",
        mapIds: [cfg.mapId || "DEMO_MAP_ID"]
      });
      const [{ Map }, { AdvancedMarkerElement, PinElement }] = await Promise.all([
        importLibrary("maps"),
        importLibrary("marker")
      ]);
      const center = userLocation ? { lat: userLocation.lat, lng: userLocation.lng } : { lat: 17.385, lng: 78.4867 };
      gmapInstance = new Map(canvas, {
        center,
        zoom: userLocation ? 12 : 5,
        mapId: cfg.mapId || "DEMO_MAP_ID",
        internalUsageAttributionIds: ["gmp_git_agentskills_v1"]
      });
      gmapInstance._dfMarkerLib = { AdvancedMarkerElement, PinElement };
      gmapInfoWindow = new (await importLibrary("maps")).InfoWindow();
      gmapInstance.addListener("click", ev => {
        if (!ownerMapPickMode || !ev?.latLng) return;
        const lat = Number(ev.latLng.lat().toFixed(6));
        const lng = Number(ev.latLng.lng().toFixed(6));
        draftPickedLocation = { lat, lng };
        updateOwnerDraftMarker(gmapInstance, draftPickedLocation);
        const status = document.getElementById("ownerPickPinStatus");
        if (status) status.textContent = `Pinned: ${lat.toFixed(6)}, ${lng.toFixed(6)} — tap Save Pin to confirm.`;
        const saveBtn = document.getElementById("ownerSavePickedPinBtn");
        if (saveBtn) saveBtn.disabled = false;
      });
      gmapLoaded = true;
      showMapError("");
      return gmapInstance;
    } catch (err) {
      showMapError(`Could not load Google Maps: ${err?.message || "Network or key error"}. Using the nearby restaurant list below.`);
      return null;
    }
  }

  function parseGoogleMapsCoordsFromText(raw) {
    const s = String(raw || "").trim();
    if (!s) return null;

    // 1. Raw "lat, lng" or "lat lng"
    const rawMatch = s.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
    if (rawMatch) {
      const lat = Number(rawMatch[1]);
      const lng = Number(rawMatch[2]);
      if (Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180) {
        return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
      }
    }

    // 2. geo:lat,lng
    const geoMatch = s.match(/^geo:(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i);
    if (geoMatch) {
      const lat = Number(geoMatch[1]);
      const lng = Number(geoMatch[2]);
      if (Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180) {
        return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
      }
    }

    // 3. Exact Google Maps place pin (!3dLAT!4dLNG)
    const pinMatch = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
    if (pinMatch) {
      const lat = Number(pinMatch[1]);
      const lng = Number(pinMatch[2]);
      if (Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180) {
        return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
      }
    }

    // 4. Query parameters (?q=lat,lng, ?ll=, ?center=, ?destination=, ?query=)
    const qMatch = s.match(/[?&](?:q|query|ll|center|destination|daddr)=(-?\d+(?:\.\d+)?)(?:%2C|,)\s*(-?\d+(?:\.\d+)?)/i);
    if (qMatch) {
      const lat = Number(qMatch[1]);
      const lng = Number(qMatch[2]);
      if (Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180) {
        return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
      }
    }

    // 5. Viewport coords (/@lat,lng,zoom)
    const atMatch = s.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (atMatch) {
      const lat = Number(atMatch[1]);
      const lng = Number(atMatch[2]);
      if (Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180) {
        return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
      }
    }

    return null;
  }

  async function resolveGoogleMapsLink(raw) {
    const clean = String(raw || "").trim();
    if (!clean) return { ok: false, error: "Paste a Google Maps link or lat, lng first." };
    const direct = parseGoogleMapsCoordsFromText(clean);
    if (direct) return { ok: true, ...direct };

    if (/^https:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.)?google\.(?:com|co\.in)\/maps|maps\.google\.(?:com|co\.in))/i.test(clean)) {
      const res = await fetch(`/api/expand-map-link?url=${encodeURIComponent(clean)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || "Could not extract coordinates from that Google Maps link." };
      }
      return { ok: true, lat: Number(data.lat), lng: Number(data.lng) };
    }

    return { ok: false, error: "Unrecognized format. Paste a Google Maps link (maps.app.goo.gl / google.com/maps) or coordinates like 17.385044, 78.486671." };
  }

  function splitAddressAndPincode(fullAddr) {
    const s = String(fullAddr || "").trim();
    const match = s.match(/(?:^|[,\s-])(\d{6})\s*$/);
    if (match) {
      const pin = match[1];
      const base = s.slice(0, match.index).replace(/[,\s-]+$/, "").trim();
      return { address: base, pincode: pin };
    }
    return { address: s, pincode: "" };
  }

  function combineAddressAndPincode(address, pincode) {
    const base = String(address || "").trim();
    const pin = String(pincode || "").replace(/\D/g, "").slice(0, 10);
    if (!pin) return base.slice(0, 200);
    if (!base) return pin.slice(0, 200);
    if (base.endsWith(pin)) return base.slice(0, 200);
    const sep = base.endsWith(",") ? " " : ", ";
    return `${base}${sep}${pin}`.slice(0, 200);
  }

  let ownerMapFormHydratedFor = "";
  let ownerMapPendingCoords = null; // { lat, lng } set by Apply Link before Save

  function getOwnedCloudRestaurants() {
    if (!currentUser) return [];
    const byId = new Map();
    Object.values(cloudRestaurants).forEach(r => {
      if (r && r.id && r.ownerId === currentUser.uid) byId.set(r.id, r);
    });
    if (isPrimaryAdminUser(currentUser)) {
      publicRestaurantsList.forEach(r => {
        if (r && r.id && !byId.has(r.id)) byId.set(r.id, r);
      });
    }
    return Array.from(byId.values());
  }

  function getSelectedOwnerMapRestaurant() {
    const manageable = getOwnedCloudRestaurants();
    if (!manageable.length) return null;
    if (ownerMapSelectedRestId) {
      const found = manageable.find(r => r.id === ownerMapSelectedRestId);
      if (found) return found;
    }
    const active = getActiveRestaurant();
    if (active) {
      const activeMatch = manageable.find(r => r.id === active.id);
      if (activeMatch) {
        ownerMapSelectedRestId = activeMatch.id;
        return activeMatch;
      }
    }
    ownerMapSelectedRestId = manageable[0].id;
    return manageable[0];
  }

  function hydrateOwnerMapForm(selected, force = false) {
    if (!selected) return;
    if (!force && ownerMapFormHydratedFor === selected.id) return;
    ownerMapFormHydratedFor = selected.id;
    ownerMapPendingCoords = null;

    const { address, pincode } = splitAddressAndPincode(selected.address || state.restaurants[selected.id]?.address || "");
    const addrEl = document.getElementById("ownerMapAddressInput");
    const cityEl = document.getElementById("ownerMapCityInput");
    const pinEl = document.getElementById("ownerMapPincodeInput");
    const linkEl = document.getElementById("ownerMapLinkInput");
    const noteEl = document.getElementById("ownerMapDraftCoordsNote");
    if (addrEl) addrEl.value = address;
    if (cityEl) cityEl.value = selected.city || state.restaurants[selected.id]?.city || "";
    if (pinEl) pinEl.value = pincode;
    if (linkEl) linkEl.value = "";
    if (noteEl) noteEl.textContent = "Coordinates are optional — you can save your address freely anytime and add or adjust the map pin whenever you want.";
  }

  function renderOwnerMapLocationPanel() {
    const panel = document.getElementById("ownerMapLocationPanel");
    if (!panel) return;
    const manageable = getOwnedCloudRestaurants();
    if (!manageable.length) {
      panel.hidden = true;
      ownerMapFormHydratedFor = "";
      ownerMapPendingCoords = null;
      if (ownerMapPickMode) setOwnerPickMode(false);
      return;
    }
    panel.hidden = false;
    const selected = getSelectedOwnerMapRestaurant();
    const isOwnRest = Boolean(selected && currentUser && selected.ownerId === currentUser.uid);
    const selEl = document.getElementById("ownerMapRestSelect");
    const selWrap = document.getElementById("ownerMapRestSelectWrap");
    if (selEl) {
      const nextSig = manageable.map(r => `${r.id}:${r.name}:${r.ownerId === currentUser?.uid ? "own" : "adm"}`).join("|");
      if (selEl.dataset.sig !== nextSig) {
        selEl.innerHTML = manageable.map(r => {
          const suffix = (currentUser && r.ownerId !== currentUser.uid) ? " (Admin)" : "";
          return `<option value="${escapeHtml(r.id)}">${escapeHtml((r.name || r.id) + suffix)}</option>`;
        }).join("");
        selEl.dataset.sig = nextSig;
      }
      if (selected && selEl.value !== selected.id) selEl.value = selected.id;
    }
    if (selWrap) selWrap.hidden = manageable.length <= 1;

    const editBtn = document.getElementById("ownerMapEditRestBtn");
    if (editBtn) editBtn.hidden = !isOwnRest;

    const hasSavedPin = Boolean(selected?.location && Number.isFinite(Number(selected.location.lat)) && Number.isFinite(Number(selected.location.lng)));
    const removePinBtn = document.getElementById("ownerRemoveMapPinBtn");
    if (removePinBtn) removePinBtn.hidden = !hasSavedPin;

    const hideDiscoverBtn = document.getElementById("ownerHideFromDiscoverBtn");
    if (hideDiscoverBtn) hideDiscoverBtn.hidden = !(isPrimaryAdminUser(currentUser) && selected && selected.isPublic !== false);

    hydrateOwnerMapForm(selected, false);

    const badge = document.getElementById("ownerMapVisBadge");
    if (badge && selected) {
      const isPub = selected.isPublic !== false;
      badge.hidden = false;
      badge.textContent = isPub ? "Public" : "Private";
      badge.classList.toggle("is-public", isPub);
    }

    const coordsEl = document.getElementById("ownerMapSavedCoords");
    if (coordsEl && selected) {
      const loc = selected.location;
      const addrLine = [selected.address, selected.city].filter(Boolean).join(", ");
      const hasCoords = loc && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lng));
      if (hasCoords) {
        const lat = Number(loc.lat);
        const lng = Number(loc.lng);
        const mapLink = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
        const visNote = selected.isPublic === false
          ? " · Currently Private (only you see this pin)."
          : " · Visible to customers on the map.";
        coordsEl.innerHTML = `${addrLine ? `Address: <strong>${escapeHtml(addrLine)}</strong> · ` : ""}Pin: <strong>${lat.toFixed(6)}, ${lng.toFixed(6)}</strong> · <a href="${escapeHtml(mapLink)}" target="_blank" rel="noopener noreferrer">Open in Maps</a>${visNote}`;
      } else if (addrLine) {
        coordsEl.innerHTML = `Address saved: <strong>${escapeHtml(addrLine)}</strong> · No map pin yet (optional — paste a Google Maps link, tap Pick on Map, or use GPS).`;
      } else {
        coordsEl.textContent = `No address or pin saved yet for "${selected.name}". Enter any address below, paste a Google Maps link, tap Pick on Map, or use GPS.`;
      }
    }

    const pickBtn = document.getElementById("ownerPickOnMapBtn");
    const pickBar = document.getElementById("ownerPickPinBar");
    const canvas = document.getElementById("nearbyMapCanvas");
    if (pickBtn) {
      pickBtn.classList.toggle("is-picking", ownerMapPickMode);
      pickBtn.textContent = ownerMapPickMode ? "Picking on Map..." : "Pick on Map";
    }
    if (pickBar) pickBar.hidden = !ownerMapPickMode;
    if (canvas) canvas.classList.toggle("is-pick-mode", ownerMapPickMode);
  }

  function clearOwnerDraftMarker() {
    if (ownerDraftMarker) {
      try { ownerDraftMarker.map = null; } catch (_) {}
      ownerDraftMarker = null;
    }
  }

  function updateOwnerDraftMarker(map, pos) {
    if (!map || !pos || !map._dfMarkerLib) return;
    const { AdvancedMarkerElement, PinElement } = map._dfMarkerLib;
    if (!AdvancedMarkerElement || !PinElement) return;
    clearOwnerDraftMarker();
    const pin = new PinElement({
      background: "#38C98A",
      borderColor: "#062116",
      glyphColor: "#062116",
      glyphText: "NEW"
    });
    ownerDraftMarker = new AdvancedMarkerElement({
      map,
      position: { lat: Number(pos.lat), lng: Number(pos.lng) },
      title: "New restaurant pin (tap Save)",
      content: pin.element
    });
  }

  function setOwnerPickMode(enabled) {
    ownerMapPickMode = Boolean(enabled);
    if (!ownerMapPickMode) {
      draftPickedLocation = null;
      clearOwnerDraftMarker();
      const saveBtn = document.getElementById("ownerSavePickedPinBtn");
      if (saveBtn) saveBtn.disabled = true;
      const status = document.getElementById("ownerPickPinStatus");
      if (status) status.textContent = "Tap anywhere on the map below to place your restaurant pin.";
    } else if (mapViewMode !== "map") {
      mapViewMode = "map";
    }
    renderOwnerMapLocationPanel();
  }

  async function saveOwnerRestaurantLocation(restId, lat, lng) {
    const target = getOwnedCloudRestaurants().find(r => r.id === restId);
    if (!target || !currentUser || (target.ownerId !== currentUser.uid && !(isPrimaryAdminUser(currentUser) && target.isPublic === true))) {
      showToast("Sign in as the restaurant owner or admin to save its map location.", "error");
      return false;
    }
    const cleanLat = Number(Number(lat).toFixed(6));
    const cleanLng = Number(Number(lng).toFixed(6));
    if (!Number.isFinite(cleanLat) || Math.abs(cleanLat) > 90 || !Number.isFinite(cleanLng) || Math.abs(cleanLng) > 180) {
      showToast("Invalid GPS coordinates.", "error");
      return false;
    }

    const location = { lat: cleanLat, lng: cleanLng };
    const saved = await updateRestaurantLocationDetails(restId, target, { location });
    if (saved && cloudRestaurants[restId]) cloudRestaurants[restId] = saved;
    if (state.restaurants[restId]) state.restaurants[restId].location = location;
    const pubIdx = publicRestaurantsList.findIndex(r => r.id === restId);
    if (pubIdx >= 0) publicRestaurantsList[pubIdx] = { ...publicRestaurantsList[pubIdx], location };
    ownerMapPendingCoords = null;
    saveState();
    setOwnerPickMode(false);
    await renderMapView();
    if (gmapInstance) {
      gmapInstance.setCenter(location);
      gmapInstance.setZoom(16);
    }
    showToast(`Saved "${target.name}" pin (${cleanLat.toFixed(6)}, ${cleanLng.toFixed(6)})!`, "success");
    return true;
  }

  async function saveOwnerCustomAddressAndLocation(restId, { address, city, location } = {}) {
    const target = getOwnedCloudRestaurants().find(r => r.id === restId);
    if (!target || !currentUser || (target.ownerId !== currentUser.uid && !(isPrimaryAdminUser(currentUser) && target.isPublic === true))) {
      showToast("Sign in as the restaurant owner or admin to update this location.", "error");
      return false;
    }
    const payload = { address, city };
    if (location && Number.isFinite(Number(location.lat)) && Number.isFinite(Number(location.lng))) {
      payload.location = { lat: Number(Number(location.lat).toFixed(6)), lng: Number(Number(location.lng).toFixed(6)) };
    }
    const saved = await updateRestaurantLocationDetails(restId, target, payload);
    const mergedUpdates = {
      address: saved.address ?? payload.address,
      city: saved.city ?? payload.city,
      ...(payload.location ? { location: payload.location } : {})
    };
    if (cloudRestaurants[restId]) cloudRestaurants[restId] = { ...cloudRestaurants[restId], ...mergedUpdates };
    if (state.restaurants[restId]) Object.assign(state.restaurants[restId], mergedUpdates);
    const pubIdx = publicRestaurantsList.findIndex(r => r.id === restId);
    if (pubIdx >= 0) publicRestaurantsList[pubIdx] = { ...publicRestaurantsList[pubIdx], ...mergedUpdates };
    ownerMapPendingCoords = null;
    saveState();
    setOwnerPickMode(false);
    hydrateOwnerMapForm(saved || { ...target, ...mergedUpdates }, true);
    renderHeaderAndBadges();
    if (activeView === "discover") renderDiscoverView();
    await renderMapView();
    if (payload.location && gmapInstance) {
      gmapInstance.setCenter(payload.location);
      gmapInstance.setZoom(16);
    }
    showToast(
      payload.location
        ? `Saved "${target.name}" address & map pin!`
        : `Saved "${target.name}" address! (No map pin set yet — optional.)`,
      "success"
    );
    return true;
  }

  async function handleRemoveMapPinAction(restId) {
    const target = publicRestaurantsList.find(r => r.id === restId)
      || cloudRestaurants[restId]
      || getOwnedCloudRestaurants().find(r => r.id === restId);
    if (!target) {
      showToast("Restaurant not found.", "error");
      return;
    }
    const isOwner = Boolean(currentUser && target.ownerId === currentUser.uid);
    const isAdminUser = isPrimaryAdminUser(currentUser);
    if (!isOwner && !(isAdminUser && target.isPublic === true)) {
      showToast("Only the restaurant owner or verified admin can remove a map pin.", "error");
      return;
    }
    if (!confirm(`Remove "${target.name}" pin from the map? (Its menu and Discover listing will stay safe.)`)) return;
    try {
      const saved = await removeRestaurantMapPin(restId, target);
      if (cloudRestaurants[restId]) cloudRestaurants[restId] = { ...cloudRestaurants[restId], location: null };
      if (state.restaurants[restId]) delete state.restaurants[restId].location;
      const pubIdx = publicRestaurantsList.findIndex(r => r.id === restId);
      if (pubIdx >= 0) {
        const nextPub = { ...publicRestaurantsList[pubIdx] };
        delete nextPub.location;
        publicRestaurantsList[pubIdx] = nextPub;
      }
      if (ownerMapFormHydratedFor === restId) ownerMapFormHydratedFor = "";
      saveState();
      if (gmapInfoWindow) gmapInfoWindow.close();
      renderDiscoverView();
      await renderMapView();
      showToast(`Removed "${saved?.name || target.name}" from the map.`, "success");
    } catch (err) {
      showToast(err?.message || "Could not remove restaurant pin.", "error");
    }
  }

  async function handleAdminHideRestaurantAction(restId) {
    if (!isPrimaryAdminUser(currentUser)) {
      showToast("Only the verified platform admin can remove restaurants from Discover & Maps.", "error");
      return;
    }
    const target = publicRestaurantsList.find(r => r.id === restId) || cloudRestaurants[restId];
    if (!target) {
      showToast("Restaurant not found.", "error");
      return;
    }
    if (!confirm(`Remove "${target.name}" from Discover Restaurants and Maps?\n\nThis hides it from public listings and clears its map pin (the owner's menu, dishes, and reviews stay preserved and can be re-published by the owner).`)) return;
    try {
      await adminHideRestaurantFromPublic(restId, target);
      publicRestaurantsList = publicRestaurantsList.filter(r => r.id !== restId);
      if (cloudRestaurants[restId]) {
        cloudRestaurants[restId] = { ...cloudRestaurants[restId], isPublic: false, location: null };
      }
      if (state.restaurants[restId]) {
        state.restaurants[restId].isPublic = false;
        delete state.restaurants[restId].location;
      }
      if (ownerMapSelectedRestId === restId) {
        ownerMapSelectedRestId = "";
        ownerMapFormHydratedFor = "";
      }
      saveState();
      if (gmapInfoWindow) gmapInfoWindow.close();
      renderDiscoverView();
      await renderMapView();
      showToast(`Removed "${target.name}" from Discover & Maps.`, "success");
    } catch (err) {
      showToast(err?.message || "Could not remove restaurant from Discover & Maps.", "error");
    }
  }

  async function renderMapView() {
    renderOwnerMapLocationPanel();
    const { rests } = getDiscoveryEnrichedData();
    const radiusKm = Number(document.getElementById("mapRadiusSelect")?.value || 0);
    const canvasWrap = document.getElementById("mapCanvasWrap");
    const listEl = document.getElementById("nearbyMapList");
    const statusEl = document.getElementById("mapLocationStatus");

    const mapToggle = document.getElementById("mapViewToggle");
    const listToggle = document.getElementById("listViewToggle");
    if (mapToggle) mapToggle.classList.toggle("active", mapViewMode === "map");
    if (listToggle) listToggle.classList.toggle("active", mapViewMode === "list");
    if (canvasWrap) canvasWrap.hidden = mapViewMode !== "map";

    let items = rests.filter(r => {
      if (radiusKm > 0 && (r.distKm === null || r.distKm > radiusKm)) return false;
      return true;
    });
    if (userLocation) {
      items.sort((a, b) => (a.distKm ?? 999999) - (b.distKm ?? 999999));
      if (statusEl) statusEl.textContent = `Sorting by distance from ${userLocation.label} (kept strictly on your device, never shared).`;
    } else if (statusEl) {
      statusEl.textContent = "Showing all public restaurants. Tap Use My GPS or choose a city to calculate distances.";
    }

    if (listEl) {
      listEl.innerHTML = items.length
        ? items.map(r => renderRestaurantCardHtml(r, r.distKm !== null ? `${r.distKm.toFixed(1)} km` : "")).join("")
        : `<div class="empty-state"><strong>No restaurants within this radius</strong>Try widening the distance filter or selecting another city.</div>`;
    }

    if (mapViewMode !== "map") return;
    const map = await ensureGoogleMapLoaded();
    if (!map) return;

    gmapMarkers.forEach(m => { try { m.map = null; } catch (_) {} });
    gmapMarkers = [];

    const { AdvancedMarkerElement, PinElement } = map._dfMarkerLib || {};
    if (!AdvancedMarkerElement || !PinElement) return;

    // Include owner's selected restaurant on the map even if it is Private so owners can verify their pin.
    const selectedOwned = getSelectedOwnerMapRestaurant();
    const markerItems = [...items];
    if (
      selectedOwned &&
      selectedOwned.location &&
      Number.isFinite(Number(selectedOwned.location.lat)) &&
      Number.isFinite(Number(selectedOwned.location.lng)) &&
      !markerItems.some(r => r.id === selectedOwned.id)
    ) {
      markerItems.push({
        ...selectedOwned,
        avgRating: null,
        distKm: userLocation ? haversineKm(userLocation.lat, userLocation.lng, Number(selectedOwned.location.lat), Number(selectedOwned.location.lng)) : null,
        _ownerPrivatePreview: true
      });
    }

    const withCoords = markerItems.filter(r => r.location && Number.isFinite(Number(r.location.lat)) && Number.isFinite(Number(r.location.lng)));
    const { LatLngBounds } = await window.google.maps.importLibrary("core");
    const bounds = new LatLngBounds();

    withCoords.forEach(r => {
      const pos = { lat: Number(r.location.lat), lng: Number(r.location.lng) };
      bounds.extend(pos);
      const isMine = Boolean(selectedOwned && r.id === selectedOwned.id);
      const pin = new PinElement({
        background: isMine ? "#38C98A" : "#FFB547",
        borderColor: isMine ? "#062116" : "#120D04",
        glyphColor: isMine ? "#062116" : "#120D04",
        glyphText: r._ownerPrivatePreview ? "MY" : (r.avgRating !== null ? r.avgRating.toFixed(1) : (isMine ? "MY" : "DF"))
      });
      const marker = new AdvancedMarkerElement({
        map,
        position: pos,
        title: r.name,
        content: pin.element
      });
      marker.addListener("click", () => {
        const dirUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${pos.lat},${pos.lng}`)}`;
        const wrap = document.createElement("div");
        wrap.style.color = "#0F172A";
        wrap.style.fontFamily = "system-ui, sans-serif";
        wrap.style.maxWidth = "230px";
        const metaLine = [
          r._ownerPrivatePreview ? "Private (only you)" : "",
          r.cuisine,
          r.avgRating !== null ? `★ ${r.avgRating.toFixed(1)}` : (r._ownerPrivatePreview ? "" : "New"),
          r.distKm !== null ? `${r.distKm.toFixed(1)} km` : ""
        ].filter(Boolean).join(" · ");
        const showAdminPinBtns = isPrimaryAdminUser(currentUser) && !r._ownerPrivatePreview;
        wrap.innerHTML = `
          <strong style="font-size:14px;">${escapeHtml(r.name)}</strong>
          <div style="font-size:12px;color:#475569;margin:3px 0;">${escapeHtml(metaLine)}</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
            <a href="${escapeHtml(dirUrl)}" target="_blank" rel="noopener noreferrer" style="color:#B45309;font-size:12px;font-weight:700;align-self:center;">Directions</a>
            <button type="button" data-map-open="${escapeHtml(r.id)}" style="background:#120D04;color:#FFB547;border:none;border-radius:6px;padding:3px 8px;font-size:12px;font-weight:600;cursor:pointer;">Open Menu</button>
            ${showAdminPinBtns ? `<button type="button" data-map-unpin="${escapeHtml(r.id)}" style="background:#F1F5F9;color:#0F172A;border:1px solid #CBD5E1;border-radius:6px;padding:3px 7px;font-size:11px;font-weight:600;cursor:pointer;">Unpin</button>` : ""}
            ${showAdminPinBtns ? `<button type="button" data-map-hide="${escapeHtml(r.id)}" style="background:#DC2626;color:#FFFFFF;border:none;border-radius:6px;padding:3px 7px;font-size:11px;font-weight:600;cursor:pointer;">Remove</button>` : ""}
          </div>`;
        const openBtn = wrap.querySelector("[data-map-open]");
        if (openBtn) {
          openBtn.addEventListener("click", () => openPublicRestaurantById(r.id));
        }
        const unpinBtn = wrap.querySelector("[data-map-unpin]");
        if (unpinBtn) {
          unpinBtn.addEventListener("click", () => handleRemoveMapPinAction(r.id));
        }
        const hideBtn = wrap.querySelector("[data-map-hide]");
        if (hideBtn) {
          hideBtn.addEventListener("click", () => handleAdminHideRestaurantAction(r.id));
        }
        gmapInfoWindow.setContent(wrap);
        gmapInfoWindow.open({ anchor: marker, map });
      });
      gmapMarkers.push(marker);
    });

    if (ownerMapPickMode && draftPickedLocation) {
      updateOwnerDraftMarker(map, draftPickedLocation);
    }

    if (ownerMapPickMode) {
      // Keep owner's current map framing steady while picking a pin.
    } else if (userLocation) {
      map.setCenter({ lat: userLocation.lat, lng: userLocation.lng });
      map.setZoom(12);
    } else if (withCoords.length > 1) {
      map.fitBounds(bounds, 48);
    } else if (withCoords.length === 1) {
      map.setCenter({ lat: Number(withCoords[0].location.lat), lng: Number(withCoords[0].location.lng) });
      map.setZoom(15);
    } else if (selectedOwned?.location && Number.isFinite(Number(selectedOwned.location.lat)) && Number.isFinite(Number(selectedOwned.location.lng))) {
      map.setCenter({ lat: Number(selectedOwned.location.lat), lng: Number(selectedOwned.location.lng) });
      map.setZoom(15);
    }
  }

  function openPublicRestaurantById(restId) {
    if (!restId) return;
    const pub = publicRestaurantsList.find(r => r.id === restId) || cloudRestaurants[restId];
    if (!state.restaurants[restId]) {
      state.restaurants[restId] = {
        id: restId,
        name: pub?.name || restId.replace(/-/g, " "),
        isPublic: pub ? pub.isPublic !== false : true,
        isDemoSeeded: false,
        foods: [],
        reviews: [],
        statuses: {}
      };
    }
    state.activeRestaurantId = restId;
    saveState();
    attachPublicMenuListener();
    refreshPublicGalleryListener();
    renderHeaderAndBadges();
    renderCategories();
    renderMenu();
    switchView("rate");
  }

  function requestBrowserGps(onDone) {
    if (!navigator.geolocation) {
      showToast("GPS is not supported in this browser. Pick a city manually.", "info");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      pos => {
        userLocation = {
          lat: Number(pos.coords.latitude.toFixed(4)),
          lng: Number(pos.coords.longitude.toFixed(4)),
          label: "your GPS location"
        };
        const citySel = document.getElementById("manualCitySelect");
        if (citySel) citySel.value = "";
        showToast("Location updated privately on your device.", "success");
        if (onDone) onDone(userLocation);
      },
      () => {
        showToast("Location permission denied. Pick a city manually instead.", "info");
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  }

  function requestExactDeviceGps(onDone, onError) {
    if (!navigator.geolocation) {
      const msg = "GPS is not supported on this device. Use Pick on Map or enter coordinates manually.";
      showToast(msg, "info");
      if (onError) onError(msg);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      pos => {
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null
        };
        if (onDone) onDone(coords);
      },
      err => {
        let msg = "Could not get GPS location. Try Pick on Map instead.";
        if (err && err.code === 1) {
          msg = "Location permission denied. Allow Location in Android Settings or use Pick on Map.";
        } else if (err && err.code === 2) {
          msg = "GPS signal unavailable. Turn on device Location/GPS or use Pick on Map.";
        } else if (err && err.code === 3) {
          msg = "GPS timed out. Move near a window/open area and try again, or use Pick on Map.";
        }
        showToast(msg, "info");
        if (onError) onError(msg);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  function bindV32Events() {
    document.getElementById("saveActiveRestFavBtn")?.addEventListener("click", () => {
      toggleFavoriteRestaurant(getActiveRestaurant());
    });

    document.getElementById("favSignInBtn")?.addEventListener("click", () => {
      ensureSignedInForAction("Please sign in with Google to save favorites.");
    });

    document.getElementById("favTabStrip")?.addEventListener("click", e => {
      const btn = e.target.closest("[data-fav-tab]");
      if (!btn) return;
      activeFavTab = btn.dataset.favTab;
      document.querySelectorAll("#favTabStrip [data-fav-tab]").forEach(b => b.classList.toggle("active", b === btn));
      renderFavoritesView();
    });

    document.getElementById("rankingTabStrip")?.addEventListener("click", e => {
      const btn = e.target.closest("[data-rank-tab]");
      if (!btn) return;
      activeRankTab = btn.dataset.rankTab;
      document.querySelectorAll("#rankingTabStrip [data-rank-tab]").forEach(b => b.classList.toggle("active", b === btn));
      renderDiscoveryRankings(getDiscoveryEnrichedData().rests);
    });

    document.getElementById("moodChipStrip")?.addEventListener("click", e => {
      const btn = e.target.closest("[data-mood]");
      if (!btn) return;
      activeAiMood = btn.dataset.mood;
      document.querySelectorAll("#moodChipStrip [data-mood]").forEach(b => b.classList.toggle("active", b === btn));
    });

    document.getElementById("runAiRecsBtn")?.addEventListener("click", () => runFoodRecommendations());

    const finderInput = document.getElementById("finderSearchInput");
    finderInput?.addEventListener("input", () => {
      renderFinderSuggestions();
      renderDiscoverView();
    });
    finderInput?.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        saveRecentSearch(finderInput.value);
        document.getElementById("finderSuggestions").hidden = true;
      }
    });
    ["finderCuisineSelect", "finderPriceSelect", "finderRatingSelect", "finderDietSelect", "finderDistanceSelect", "finderSortSelect"].forEach(id => {
      document.getElementById(id)?.addEventListener("change", renderDiscoverView);
    });
    document.getElementById("finderResetBtn")?.addEventListener("click", () => {
      if (finderInput) finderInput.value = "";
      ["finderCuisineSelect", "finderPriceSelect", "finderDietSelect"].forEach(id => { const el = document.getElementById(id); if (el) el.value = "all"; });
      ["finderRatingSelect", "finderDistanceSelect"].forEach(id => { const el = document.getElementById(id); if (el) el.value = "0"; });
      const sortEl = document.getElementById("finderSortSelect");
      if (sortEl) sortEl.value = "rating";
      renderDiscoverView();
    });
    document.getElementById("finderUseGpsBtn")?.addEventListener("click", () => requestBrowserGps(() => renderDiscoverView()));
    document.getElementById("useGpsBtn")?.addEventListener("click", () => requestBrowserGps(() => renderMapView()));
    document.getElementById("manualCitySelect")?.addEventListener("change", e => {
      const val = e.target.value;
      if (!val) {
        userLocation = null;
      } else {
        const [lat, lng] = val.split(",").map(Number);
        const label = e.target.options[e.target.selectedIndex]?.text || "selected city";
        userLocation = { lat, lng, label };
      }
      renderMapView();
    });
    document.getElementById("mapRadiusSelect")?.addEventListener("change", () => renderMapView());
    document.getElementById("mapViewToggle")?.addEventListener("click", () => { mapViewMode = "map"; renderMapView(); });
    document.getElementById("listViewToggle")?.addEventListener("click", () => { mapViewMode = "list"; renderMapView(); });

    // Owner & Admin restaurant location pinning controls inside #view-map
    document.getElementById("ownerMapRestSelect")?.addEventListener("change", e => {
      ownerMapSelectedRestId = e.target.value;
      ownerMapFormHydratedFor = "";
      ownerMapPendingCoords = null;
      setOwnerPickMode(false);
      renderMapView();
    });
    document.getElementById("ownerApplyMapLinkBtn")?.addEventListener("click", async () => {
      const input = document.getElementById("ownerMapLinkInput");
      const btn = document.getElementById("ownerApplyMapLinkBtn");
      const note = document.getElementById("ownerMapDraftCoordsNote");
      const raw = (input?.value || "").trim();
      if (!raw) {
        showToast("Paste a Google Maps link or coordinates (e.g. 17.385044, 78.486671).", "info");
        input?.focus();
        return;
      }
      if (btn) { btn.disabled = true; btn.textContent = "Checking…"; }
      try {
        const result = await resolveGoogleMapsLink(raw);
        if (!result.ok) {
          showToast(result.error, "info");
          return;
        }
        ownerMapPendingCoords = { lat: result.lat, lng: result.lng };
        if (note) {
          note.textContent = `Ready to save pin: ${result.lat.toFixed(6)}, ${result.lng.toFixed(6)} — tap Save Address & Location to confirm.`;
        }
        if (mapViewMode !== "map") mapViewMode = "map";
        await renderMapView();
        if (gmapInstance) {
          updateOwnerDraftMarker(gmapInstance, ownerMapPendingCoords);
          gmapInstance.setCenter(ownerMapPendingCoords);
          gmapInstance.setZoom(16);
        }
        showToast(`Pin found (${result.lat.toFixed(6)}, ${result.lng.toFixed(6)}). Tap Save Address & Location!`, "success");
      } catch (_) {
        showToast("Could not check that Google Maps link right now.", "error");
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = "Apply Link"; }
      }
    });
    document.getElementById("ownerSaveCustomLocBtn")?.addEventListener("click", async () => {
      const target = getSelectedOwnerMapRestaurant();
      if (!target) {
        showToast("Sign in as a restaurant owner or admin first.", "info");
        return;
      }
      const btn = document.getElementById("ownerSaveCustomLocBtn");
      const addrRaw = (document.getElementById("ownerMapAddressInput")?.value || "").trim();
      const city = (document.getElementById("ownerMapCityInput")?.value || "").trim().slice(0, 60);
      const pincode = (document.getElementById("ownerMapPincodeInput")?.value || "").trim();
      const linkRaw = (document.getElementById("ownerMapLinkInput")?.value || "").trim();
      const address = combineAddressAndPincode(addrRaw, pincode);

      if (btn) { btn.disabled = true; btn.textContent = "Saving…"; }
      try {
        let locToSave = ownerMapPendingCoords || draftPickedLocation || null;
        if (!locToSave && linkRaw) {
          const parsed = await resolveGoogleMapsLink(linkRaw);
          if (!parsed.ok) {
            showToast(parsed.error, "info");
            return;
          }
          locToSave = { lat: parsed.lat, lng: parsed.lng };
        }
        await saveOwnerCustomAddressAndLocation(target.id, { address, city, location: locToSave });
      } catch (err) {
        showToast(err?.message || "Could not save custom address & location.", "error");
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = "Save Address & Location"; }
      }
    });
    document.getElementById("ownerPinCurrentGpsBtn")?.addEventListener("click", () => {
      const target = getSelectedOwnerMapRestaurant();
      if (!target) {
        showToast("Sign in as a restaurant owner first.", "info");
        return;
      }
      const btn = document.getElementById("ownerPinCurrentGpsBtn");
      const origText = btn ? btn.textContent : "";
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Getting GPS…";
      }
      requestExactDeviceGps(
        async coords => {
          try {
            if (btn) btn.textContent = "Saving…";
            await saveOwnerRestaurantLocation(target.id, coords.lat, coords.lng);
          } catch (err) {
            showToast(err?.message || "Could not save restaurant location.", "error");
          } finally {
            if (btn) {
              btn.disabled = false;
              btn.textContent = origText || "Pin My Current GPS & Save";
            }
          }
        },
        () => {
          if (btn) {
            btn.disabled = false;
            btn.textContent = origText || "Pin My Current GPS & Save";
          }
        }
      );
    });
    document.getElementById("ownerPickOnMapBtn")?.addEventListener("click", async () => {
      if (!getSelectedOwnerMapRestaurant()) {
        showToast("Sign in as a restaurant owner first.", "info");
        return;
      }
      const nextMode = !ownerMapPickMode;
      setOwnerPickMode(nextMode);
      if (nextMode) {
        await renderMapView();
        const selected = getSelectedOwnerMapRestaurant();
        if (gmapInstance && selected?.location && Number.isFinite(Number(selected.location.lat)) && Number.isFinite(Number(selected.location.lng))) {
          gmapInstance.setCenter({ lat: Number(selected.location.lat), lng: Number(selected.location.lng) });
          gmapInstance.setZoom(16);
        }
        showToast("Tap anywhere on the map to drop your restaurant pin.", "info");
      }
    });
    document.getElementById("ownerSavePickedPinBtn")?.addEventListener("click", async () => {
      const target = getSelectedOwnerMapRestaurant();
      if (!target || !draftPickedLocation) {
        showToast("Tap on the map first to place your pin.", "info");
        return;
      }
      const btn = document.getElementById("ownerSavePickedPinBtn");
      if (btn) { btn.disabled = true; btn.textContent = "Saving…"; }
      try {
        await saveOwnerRestaurantLocation(target.id, draftPickedLocation.lat, draftPickedLocation.lng);
      } catch (err) {
        showToast(err?.message || "Could not save pinned location.", "error");
      } finally {
        if (btn) { btn.disabled = !draftPickedLocation; btn.textContent = "Save Pin"; }
      }
    });
    document.getElementById("ownerCancelPickPinBtn")?.addEventListener("click", () => {
      setOwnerPickMode(false);
    });
    document.getElementById("ownerMapEditRestBtn")?.addEventListener("click", () => {
      const target = getSelectedOwnerMapRestaurant();
      if (target) openEditRestaurantModal(target.id);
    });
    document.getElementById("ownerRemoveMapPinBtn")?.addEventListener("click", () => {
      const target = getSelectedOwnerMapRestaurant();
      if (target) handleRemoveMapPinAction(target.id);
    });
    document.getElementById("ownerHideFromDiscoverBtn")?.addEventListener("click", () => {
      const target = getSelectedOwnerMapRestaurant();
      if (target) handleAdminHideRestaurantAction(target.id);
    });

    // Review multi-photo upload
    document.getElementById("reviewPhotosInput")?.addEventListener("change", async e => {
      const files = Array.from(e.target.files || []);
      e.target.value = "";
      const remaining = 3 - draftReviewPhotos.length;
      if (remaining <= 0) {
        showToast("Maximum 3 photos per review.", "info");
        return;
      }
      for (const file of files.slice(0, remaining)) {
        try {
          const dataUrl = await compressImageToDataUrl(file);
          draftReviewPhotos.push(dataUrl);
        } catch (err) {
          showToast(err?.message || "Could not attach photo.", "error");
        }
      }
      renderReviewPhotosPreview();
    });

    // Restaurant cover photo upload
    document.getElementById("editRestCoverInput")?.addEventListener("change", async e => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      try {
        const dataUrl = await compressImageToDataUrl(file, 1100, 0.72);
        draftRestCoverImage = dataUrl;
        const prev = document.getElementById("editRestCoverPreview");
        const clr = document.getElementById("clearRestCoverBtn");
        if (prev) { prev.src = dataUrl; prev.hidden = false; }
        if (clr) clr.hidden = false;
      } catch (err) {
        showToast(err?.message || "Could not process cover photo.", "error");
      }
    });
    document.getElementById("clearRestCoverBtn")?.addEventListener("click", () => {
      draftRestCoverImage = "";
      const prev = document.getElementById("editRestCoverPreview");
      const clr = document.getElementById("clearRestCoverBtn");
      if (prev) { prev.src = ""; prev.hidden = true; }
      if (clr) clr.hidden = true;
    });

    // Google Maps Link & Geocode & GPS inside Edit Restaurant Modal
    document.getElementById("applyEditRestMapLinkBtn")?.addEventListener("click", async () => {
      const input = document.getElementById("editRestMapLink");
      const btn = document.getElementById("applyEditRestMapLinkBtn");
      const raw = (input?.value || "").trim();
      if (!raw) {
        showToast("Paste a Google Maps link or lat, lng first.", "info");
        input?.focus();
        return;
      }
      if (btn) { btn.disabled = true; btn.textContent = "Checking…"; }
      try {
        const result = await resolveGoogleMapsLink(raw);
        if (!result.ok) {
          showToast(result.error, "info");
          return;
        }
        document.getElementById("editRestLat").value = String(result.lat);
        document.getElementById("editRestLng").value = String(result.lng);
        showToast(`Coordinates applied (${result.lat.toFixed(6)}, ${result.lng.toFixed(6)}). Tap Save Changes!`, "success");
      } catch (_) {
        showToast("Could not check that Google Maps link right now.", "error");
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = "Apply Link"; }
      }
    });
    document.getElementById("geocodeRestBtn")?.addEventListener("click", async () => {
      const addr = [
        document.getElementById("editRestAddress")?.value || "",
        document.getElementById("editRestCity")?.value || ""
      ].filter(Boolean).join(", ");
      if (addr.length < 3) {
        showToast("Enter an address or city first.", "info");
        return;
      }
      try {
        const res = await fetch(`/api/geocode?address=${encodeURIComponent(addr)}`);
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || "Address geocoding unavailable. Enter lat/lng or tap Use Current GPS.", "info");
          return;
        }
        document.getElementById("editRestLat").value = String(data.lat);
        document.getElementById("editRestLng").value = String(data.lng);
        showToast("Coordinates found from address!", "success");
      } catch (_) {
        showToast("Could not geocode address right now.", "error");
      }
    });
    document.getElementById("useRestGpsBtn")?.addEventListener("click", () => {
      const btn = document.getElementById("useRestGpsBtn");
      if (btn) { btn.disabled = true; btn.textContent = "Getting GPS…"; }
      requestExactDeviceGps(
        loc => {
          document.getElementById("editRestLat").value = String(loc.lat);
          document.getElementById("editRestLng").value = String(loc.lng);
          showToast(`GPS captured (${loc.lat.toFixed(6)}, ${loc.lng.toFixed(6)}). Tap Save Changes!`, "success");
          if (btn) { btn.disabled = false; btn.textContent = "Use Current GPS"; }
        },
        () => {
          if (btn) { btn.disabled = false; btn.textContent = "Use Current GPS"; }
        }
      );
    });

    // Report Modal handlers
    document.getElementById("closeReportModal")?.addEventListener("click", closeReportModal);
    document.getElementById("cancelReportBtn")?.addEventListener("click", closeReportModal);
    document.getElementById("reportModal")?.addEventListener("click", e => {
      if (e.target.id === "reportModal") closeReportModal();
    });
    document.getElementById("reportForm")?.addEventListener("submit", async e => {
      e.preventDefault();
      const reviewId = document.getElementById("reportReviewId").value;
      const restaurantId = document.getElementById("reportRestaurantId").value;
      const reason = document.getElementById("reportReasonSelect").value;
      const detail = document.getElementById("reportDetailInput").value.trim();
      const btn = document.getElementById("submitReportBtn");
      btn.disabled = true;
      try {
        await submitReviewReport({ reviewId, restaurantId, reason, detail });
        closeReportModal();
        showToast("Report submitted for Admin review. Thank you!", "success");
      } catch (err) {
        showToast(err?.message || "Could not submit report.", "error");
      } finally {
        btn.disabled = false;
      }
    });

    // Food Nutrition Analyzer bindings
    document.getElementById("openFullNutritionBtn")?.addEventListener("click", () => {
      if (modalDishId) openNutritionModal(modalDishId);
    });
    document.getElementById("closeNutritionModal")?.addEventListener("click", () => closeNutritionModal());
    document.getElementById("nutritionModal")?.addEventListener("click", e => {
      if (e.target.id === "nutritionModal") closeNutritionModal();
    });
    document.getElementById("migrateNutritionBtn")?.addEventListener("click", migrateMissingNutrition);
    document.getElementById("nutRetryBtn")?.addEventListener("click", () => {
      const dish = getDishByIdAny(activeNutritionDishId);
      if (!dish) return;
      runNutritionAnalysisForDish(dish, cloudRestaurants[dish.restaurantId] || getActiveRestaurant(), { showToasts: true });
    });
    document.getElementById("nutRecalcOwnerBtn")?.addEventListener("click", () => {
      const dish = getDishByIdAny(activeNutritionDishId);
      if (!dish) return;
      runNutritionAnalysisForDish(dish, cloudRestaurants[dish.restaurantId] || getActiveRestaurant(), { showToasts: true });
    });
    document.getElementById("nutEditOwnerBtn")?.addEventListener("click", () => {
      if (activeNutritionDishId) openNutritionEditModal(activeNutritionDishId);
    });
    document.getElementById("nutRateFromHereBtn")?.addEventListener("click", () => {
      const targetId = activeNutritionDishId;
      closeNutritionModal({ skipHistoryPop: true });
      if (targetId) openRatingModal(targetId);
    });
    document.querySelectorAll(".nut-portion-pill").forEach(btn => {
      btn.addEventListener("click", () => {
        activeNutritionPortion = btn.dataset.portion || "100g";
        renderNutritionModal();
      });
    });
    document.getElementById("nutCustomGramsInput")?.addEventListener("input", () => {
      if (activeNutritionPortion === "custom") renderNutritionModal();
    });

    // Owner Nutrition Editor bindings
    document.getElementById("closeNutEditModal")?.addEventListener("click", () => closeNutritionEditModal());
    document.getElementById("nutritionEditModal")?.addEventListener("click", e => {
      if (e.target.id === "nutritionEditModal") closeNutritionEditModal();
    });
    document.getElementById("nutAddIngredientRowBtn")?.addEventListener("click", () => addNutIngredientRow());
    document.getElementById("nutEditAllergensPicker")?.addEventListener("click", e => {
      const chip = e.target.closest("[data-nut-allergen]");
      if (!chip) return;
      const a = chip.dataset.nutAllergen;
      if (nutEditAllergens.has(a)) nutEditAllergens.delete(a);
      else nutEditAllergens.add(a);
      renderNutEditAllergensPicker();
    });
    document.getElementById("nutRecalculateFromIngBtn")?.addEventListener("click", async () => {
      const dish = getDishByIdAny(nutEditDishId);
      if (!dish) return;
      const ingredients = collectNutEditIngredients();
      if (!ingredients.length) {
        showToast("Add at least one ingredient with a quantity first.", "info");
        return;
      }
      const servingSizeGrams = Number(document.getElementById("nutEditServingInput").value) || 0;
      const btn = document.getElementById("nutRecalculateFromIngBtn");
      btn.disabled = true;
      try {
        const res = await callNutritionAnalyzeApi({
          name: dish.name,
          description: dish.description || "",
          category: dish.category,
          diet: dish.diet,
          servingSizeGrams,
          ingredients
        });
        document.getElementById("nutEditServingInput").value = String(res.servingSizeGrams);
        populateNutEditMacros(res.perServing);
        nutEditAllergens = new Set(Array.isArray(res.allergens) ? res.allergens : []);
        renderNutEditAllergensPicker();
        showToast("Recalculated nutrition from your ingredients!", "success");
      } catch (err) {
        showToast(err?.message || "Could not recalculate nutrition.", "error");
      } finally {
        btn.disabled = false;
      }
    });
    document.getElementById("nutEditAutoDetectBtn")?.addEventListener("click", async () => {
      const dish = getDishByIdAny(nutEditDishId);
      if (!dish) return;
      const btn = document.getElementById("nutEditAutoDetectBtn");
      btn.disabled = true;
      try {
        const res = await callNutritionAnalyzeApi({
          name: dish.name,
          description: dish.description || "",
          category: dish.category,
          diet: dish.diet
        });
        document.getElementById("nutEditServingInput").value = String(res.servingSizeGrams);
        const list = document.getElementById("nutEditIngredientsList");
        list.innerHTML = "";
        (res.ingredients || []).forEach(addNutIngredientRow);
        populateNutEditMacros(res.perServing);
        nutEditAllergens = new Set(Array.isArray(res.allergens) ? res.allergens : []);
        renderNutEditAllergensPicker();
        showToast("Auto-detected generic recipe — please review before saving.", "info");
      } catch (err) {
        showToast(err?.message || "Auto-detect failed.", "error");
      } finally {
        btn.disabled = false;
      }
    });
    document.getElementById("nutritionEditForm")?.addEventListener("submit", handleNutritionEditSubmit);

    // Global delegated clicks for v32 controls
    document.addEventListener("click", async e => {
      const remPhoto = e.target.closest("[data-remove-review-photo]");
      if (remPhoto) {
        draftReviewPhotos.splice(Number(remPhoto.dataset.removeReviewPhoto), 1);
        renderReviewPhotosPreview();
        return;
      }
      const sugg = e.target.closest("[data-pick-suggestion]");
      if (sugg) {
        const val = sugg.dataset.pickSuggestion;
        if (finderInput) finderInput.value = val;
        document.getElementById("finderSuggestions").hidden = true;
        saveRecentSearch(val);
        renderDiscoverView();
        return;
      }
      const recent = e.target.closest("[data-recent-search]");
      if (recent) {
        if (finderInput) finderInput.value = recent.dataset.recentSearch;
        renderDiscoverView();
        return;
      }
      const openRest = e.target.closest("[data-open-public-rest]");
      if (openRest) {
        openPublicRestaurantById(openRest.dataset.openPublicRest);
        return;
      }
      const adminUnpin = e.target.closest("[data-admin-remove-map-pin]");
      if (adminUnpin) {
        handleRemoveMapPinAction(adminUnpin.dataset.adminRemoveMapPin);
        return;
      }
      const adminHide = e.target.closest("[data-admin-hide-rest]");
      if (adminHide) {
        handleAdminHideRestaurantAction(adminHide.dataset.adminHideRest);
        return;
      }
      const favRest = e.target.closest("[data-toggle-fav-rest]");
      if (favRest) {
        const r = publicRestaurantsList.find(x => x.id === favRest.dataset.toggleFavRest)
          || cloudRestaurants[favRest.dataset.toggleFavRest];
        toggleFavoriteRestaurant(r);
        return;
      }
      const favDish = e.target.closest("[data-toggle-fav-dish]");
      if (favDish) {
        const dId = favDish.dataset.toggleFavDish;
        const dList = favDish.dataset.favList || "wishlist";
        const d = getActiveRestaurant().foods.find(f => f.id === dId) || allPublicDishesList.find(f => f.id === dId);
        toggleFavoriteDish(d, dList);
        return;
      }
      const remFav = e.target.closest("[data-remove-fav]");
      if (remFav) {
        try {
          await removeFavorite(remFav.dataset.removeFav);
          showToast("Removed from saved items.", "info");
        } catch (err) {
          showToast(err?.message || "Could not remove saved item.", "error");
        }
        return;
      }
      const helpfulBtn = e.target.closest("[data-helpful-review]");
      if (helpfulBtn) {
        const u = await ensureSignedInForAction("Sign in with Google to vote helpful.");
        if (!u) return;
        try {
          await toggleReviewHelpful(helpfulBtn.dataset.helpfulReview);
        } catch (err) {
          showToast(err?.message || "Could not update vote.", "error");
        }
        return;
      }
      const repBtn = e.target.closest("[data-report-review]");
      if (repBtn) {
        openReportModal(repBtn.dataset.reportReview, repBtn.dataset.reportRest);
        return;
      }
      const saveReplyBtn = e.target.closest("[data-save-reply]");
      if (saveReplyBtn) {
        const revId = saveReplyBtn.dataset.saveReply;
        const input = document.querySelector(`[data-reply-input="${CSS.escape(revId)}"]`);
        try {
          await replyToReview(revId, { ownerReply: input ? input.value.trim() : "" });
          showToast("Reply saved!", "success");
        } catch (err) {
          showToast(err?.message || "Could not save reply.", "error");
        }
        return;
      }
      const editMyRev = e.target.closest("[data-edit-my-review]");
      if (editMyRev) {
        const rev = mySubmittedReviews.find(r => r.id === editMyRev.dataset.editMyReview);
        if (rev) openRatingModal(rev.dishId, rev.stars, rev);
        return;
      }
      const delMyRev = e.target.closest("[data-delete-my-review]");
      if (delMyRev) {
        const rev = mySubmittedReviews.find(r => r.id === delMyRev.dataset.deleteMyReview);
        if (!rev) return;
        try {
          await deleteReviewDoc(rev.id, rev.dishId, rev.stars);
          showToast("Your review was deleted.", "success");
        } catch (err) {
          showToast(err?.message || "Could not delete review.", "error");
        }
        return;
      }
      const admDel = e.target.closest("[data-admin-delete-reported]");
      if (admDel) {
        const rep = adminReports.find(r => r.id === admDel.dataset.adminDeleteReported);
        if (!rep) return;
        try {
          await adminDeleteReportedReview(rep);
          showToast("Reported review removed and logged.", "success");
        } catch (err) {
          showToast(err?.message || "Could not delete reported review.", "error");
        }
        return;
      }
      const admRes = e.target.closest("[data-admin-resolve-report]");
      if (admRes) {
        try {
          await resolveReportDoc(admRes.dataset.adminResolveReport, admRes.dataset.status || "resolved");
          showToast("Report status updated.", "success");
        } catch (err) {
          showToast(err?.message || "Could not update report.", "error");
        }
        return;
      }
    });

    document.addEventListener("change", async e => {
      const galToggle = e.target.closest("[data-toggle-gallery]");
      if (galToggle) {
        const revId = galToggle.dataset.toggleGallery;
        try {
          await replyToReview(revId, { isPublicGallery: galToggle.checked });
          showToast(galToggle.checked ? "Added to public photo gallery." : "Hidden from public photo gallery.", "success");
        } catch (err) {
          galToggle.checked = !galToggle.checked;
          showToast(err?.message || "Could not update gallery visibility (only public restaurants can publish to gallery).", "error");
        }
      }
    });
  }

  function initV32Features() {
    initThemeToggle();
    bindV32Events();
    refreshAiStatus();
    // Web v54 strict privacy: never preload or display other owners' restaurants in discovery feeds.
    publicRestaurantsList = [];
    allPublicDishesList = [];
    refreshPublicGalleryListener();
  }

  /* =========================== INIT =========================== */

  /* =========================== IN-APP UPDATE SYSTEM =========================== */

  const CURRENT_WEB_VERSION = "74";
  const UPDATE_DISMISS_KEY = "dineflow_dismissed_update_v1";
  let pendingUpdateInfo = null; // { kind: "apk" | "web", versionLabel, versionCode, apkUrl, mirrorUrl, releaseNotes, forceUpdate }
  let activeUpdateIsForced = false;
  let waitingPermissionResume = false;
  let lastVersionCheckMs = 0;

  function parseSemverTuple(v) {
    return String(v || "0.0.0")
      .replace(/^v/i, "")
      .split(".")
      .map(n => {
        const num = parseInt(n, 10);
        return Number.isFinite(num) ? num : 0;
      });
  }

  function compareSemver(a, b) {
    const pa = parseSemverTuple(a);
    const pb = parseSemverTuple(b);
    for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
      const da = pa[i] || 0;
      const db = pb[i] || 0;
      if (da < db) return -1;
      if (da > db) return 1;
    }
    return 0;
  }

  function getInstalledApkInfo() {
    if (window.DineFlowUpdater && typeof window.DineFlowUpdater.getInstalledVersionCode === "function") {
      try {
        return {
          isApk: true,
          hasNativeUpdater: true,
          versionCode: Number(window.DineFlowUpdater.getInstalledVersionCode()) || 0,
          versionName: String(window.DineFlowUpdater.getInstalledVersionName() || "0.0.0")
        };
      } catch (_) {}
    }
    const ua = navigator.userAgent || "";
    const m = ua.match(/DineFlowAndroid\/(\d+\.\d+\.\d+)/i);
    if (m) {
      return {
        isApk: true,
        hasNativeUpdater: false,
        versionCode: 0,
        versionName: m[1]
      };
    }
    return { isApk: false, hasNativeUpdater: false, versionCode: 0, versionName: "" };
  }

  function refreshDrawerVersionLabel() {
    const label = document.getElementById("drawerVersionLabel");
    if (!label) return;
    const apk = getInstalledApkInfo();
    label.textContent = apk.isApk
      ? `App v${apk.versionName} · Web v${CURRENT_WEB_VERSION}`
      : `Web v${CURRENT_WEB_VERSION}`;
  }

  function setUpdateProgressUi(percent, status, message) {
    const wrap = document.getElementById("updateProgressWrap");
    const fill = document.getElementById("updateProgressFill");
    const text = document.getElementById("updateProgressText");
    const btn = document.getElementById("appUpdateNowBtn");
    if (wrap) wrap.hidden = false;
    if (fill) fill.style.width = `${Math.max(0, Math.min(100, Number(percent) || 0))}%`;
    if (text && message) text.textContent = message;

    if (btn) {
      if (status === "downloading" || status === "busy") {
        btn.disabled = true;
        btn.textContent = `Downloading ${Math.round(Number(percent) || 0)}%…`;
      } else if (status === "permission_required") {
        btn.disabled = false;
        btn.textContent = "Allow Install Permission";
        waitingPermissionResume = true;
      } else if (status === "ready") {
        btn.disabled = false;
        btn.textContent = "Open Installer Again";
      } else if (status === "error") {
        btn.disabled = false;
        btn.textContent = "Retry Update";
      }
    }
  }

  function openAppUpdateModal(info) {
    const modal = document.getElementById("appUpdateModal");
    if (!modal || !info) return;
    pendingUpdateInfo = info;
    activeUpdateIsForced = Boolean(info.forceUpdate);

    const eyebrow = document.getElementById("appUpdateEyebrow");
    const title = document.getElementById("appUpdateTitle");
    const pill = document.getElementById("appUpdateVersionPill");
    const notes = document.getElementById("appUpdateNotes");
    const safeNote = document.getElementById("appUpdateSafeNote");
    const laterBtn = document.getElementById("appUpdateLaterBtn");
    const nowBtn = document.getElementById("appUpdateNowBtn");
    const progWrap = document.getElementById("updateProgressWrap");

    if (eyebrow) eyebrow.textContent = activeUpdateIsForced ? "Required Update" : "Update Available";
    if (title) title.textContent = info.kind === "apk" ? "Update DineFlow App" : "New Version Ready";
    if (pill) pill.textContent = info.versionLabel || "New";
    if (notes) notes.textContent = info.releaseNotes || "A newer version of DineFlow is available with improvements and fixes.";
    if (safeNote) {
      safeNote.textContent = info.kind === "apk"
        ? "Updates directly in place — do NOT uninstall DineFlow. Your login and saved data stay safe."
        : "Reloads instantly with the latest features — no uninstall or reinstall needed.";
    }
    if (laterBtn) laterBtn.hidden = activeUpdateIsForced;
    if (progWrap) progWrap.hidden = true;
    if (nowBtn) {
      nowBtn.disabled = false;
      nowBtn.textContent = info.kind === "apk" ? "Update Now" : "Refresh & Update";
    }

    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    syncBodyModalLock();
    pushModalHistory("appUpdateModal");
  }

  function closeAppUpdateModal(opts = null) {
    if (activeUpdateIsForced && !(opts && opts.allowForceClose)) return;
    const modal = document.getElementById("appUpdateModal");
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    syncBodyModalLock();
    popModalHistoryIfTop("appUpdateModal", opts);
  }

  function startApkInAppUpdate(apkUrl, fallbackMirrorUrl) {
    const targetUrl = apkUrl || fallbackMirrorUrl;
    if (!targetUrl) {
      showToast("Update download link unavailable right now.", "error");
      return;
    }
    if (window.DineFlowUpdater && typeof window.DineFlowUpdater.downloadAndInstallUpdate === "function") {
      try {
        if (!window.DineFlowUpdater.canRequestPackageInstalls()) {
          setUpdateProgressUi(0, "permission_required", "Tap Allow Install Permission, enable DineFlow, then return here to install.");
          window.DineFlowUpdater.openInstallPermissionSettings();
          return;
        }
        setUpdateProgressUi(2, "downloading", "Connecting to update server…");
        window.DineFlowUpdater.downloadAndInstallUpdate(targetUrl);
      } catch (err) {
        setUpdateProgressUi(0, "error", err?.message || "Could not start in-app update.");
      }
      return;
    }
    // Older v2.1.0 APK without native DineFlowUpdater bridge: download directly via release link
    setUpdateProgressUi(100, "ready", "Download started — open DineFlow.apk and tap Update (do NOT uninstall).");
    window.location.href = targetUrl;
  }

  async function applyWebUpdateNow() {
    const nowBtn = document.getElementById("appUpdateNowBtn");
    if (nowBtn) { nowBtn.disabled = true; nowBtn.textContent = "Updating…"; }
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.update().catch(() => {});
          if (reg.waiting) {
            reg.waiting.postMessage({ type: "SKIP_WAITING" });
          }
        }
      }
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
    } catch (_) {}
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("updated", String(Date.now()));
    window.location.replace(nextUrl.toString());
  }

  async function checkForAppUpdates(manual = false) {
    const now = Date.now();
    if (!manual && now - lastVersionCheckMs < 60000) return;
    lastVersionCheckMs = now;
    if (manual) showToast("Checking for updates…", "info");

    try {
      const res = await fetch(`/api/app-version?t=${now}`, { cache: "no-store" });
      if (!res.ok) {
        if (manual) showToast("Could not check for updates right now.", "info");
        return;
      }
      const data = await res.json();
      const apk = getInstalledApkInfo();
      const latestApkCode = Number(data.apkVersionCode) || 0;
      const latestApkName = String(data.apkVersionName || "");
      const latestWeb = String(data.webVersion || "");
      const force = Boolean(data.forceUpdate || (apk.isApk && apk.versionCode > 0 && data.minSupportedVersionCode && apk.versionCode < Number(data.minSupportedVersionCode)));

      let dismissedId = "";
      try { dismissedId = sessionStorage.getItem(UPDATE_DISMISS_KEY) || ""; } catch (_) {}

      const needsApkUpdate = apk.isApk && (
        (apk.versionCode > 0 && latestApkCode > apk.versionCode) ||
        (latestApkName && compareSemver(apk.versionName, latestApkName) < 0)
      );
      if (needsApkUpdate) {
        const updateKey = `apk:${latestApkName}:${latestApkCode}`;
        if (!manual && !force && dismissedId === updateKey) return;
        openAppUpdateModal({
          kind: "apk",
          key: updateKey,
          versionLabel: `v${latestApkName}`,
          versionCode: latestApkCode,
          apkUrl: data.apkUrl,
          mirrorUrl: data.apkMirrorUrl,
          releaseNotes: data.releaseNotes,
          forceUpdate: force
        });
        return;
      }

      const needsWebUpdate = latestWeb && latestWeb !== CURRENT_WEB_VERSION;
      if (needsWebUpdate) {
        const updateKey = `web:${latestWeb}`;
        if (!manual && !force && dismissedId === updateKey) return;
        openAppUpdateModal({
          kind: "web",
          key: updateKey,
          versionLabel: `Web v${latestWeb}`,
          releaseNotes: data.releaseNotes,
          forceUpdate: force
        });
        return;
      }

      if (manual) {
        const curLabel = apk.isApk ? `DineFlow v${apk.versionName} (Web v${CURRENT_WEB_VERSION})` : `DineFlow Web v${CURRENT_WEB_VERSION}`;
        showToast(`You're up to date! (${curLabel})`, "success");
      }
    } catch (_) {
      if (manual) showToast("Offline — could not check for updates.", "info");
    }
  }

  function initInAppUpdater() {
    refreshDrawerVersionLabel();

    window.__dfUpdateProgress = (percent, status, message) => {
      setUpdateProgressUi(percent, status, message);
    };
    window.__dfTriggerInAppApkUpdate = url => {
      const apk = getInstalledApkInfo();
      openAppUpdateModal({
        kind: "apk",
        key: `manual-apk:${Date.now()}`,
        versionLabel: apk.isApk ? `Update from v${apk.versionName}` : "Latest APK",
        apkUrl: url,
        mirrorUrl: url,
        releaseNotes: "Ready to download and install directly inside DineFlow without uninstalling.",
        forceUpdate: false
      });
      startApkInAppUpdate(url, url);
    };
    window.__dfOnNativeResume = () => {
      if (waitingPermissionResume && window.DineFlowUpdater?.canRequestPackageInstalls?.() && pendingUpdateInfo?.kind === "apk") {
        waitingPermissionResume = false;
        startApkInAppUpdate(pendingUpdateInfo.apkUrl, pendingUpdateInfo.mirrorUrl);
      } else {
        checkForAppUpdates(false);
      }
    };

    document.getElementById("drawerCheckUpdateBtn")?.addEventListener("click", () => {
      closeNavDrawer();
      checkForAppUpdates(true);
    });
    document.getElementById("appUpdateLaterBtn")?.addEventListener("click", () => {
      if (pendingUpdateInfo?.key) {
        try { sessionStorage.setItem(UPDATE_DISMISS_KEY, pendingUpdateInfo.key); } catch (_) {}
      }
      closeAppUpdateModal();
    });
    document.getElementById("appUpdateNowBtn")?.addEventListener("click", () => {
      if (!pendingUpdateInfo) return;
      if (pendingUpdateInfo.kind === "apk") {
        startApkInAppUpdate(pendingUpdateInfo.apkUrl, pendingUpdateInfo.mirrorUrl);
      } else {
        applyWebUpdateNow();
      }
    });
    document.getElementById("appUpdateModal")?.addEventListener("click", e => {
      if (e.target.id === "appUpdateModal" && !activeUpdateIsForced) {
        closeAppUpdateModal();
      }
    });

    // Check automatically after launch, on tab resume, and every 30 min
    setTimeout(() => checkForAppUpdates(false), 2500);
    setInterval(() => checkForAppUpdates(false), 30 * 60 * 1000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") checkForAppUpdates(false);
    });
  }

  function init() {
    window.addEventListener("error", evt => {
      if (evt && evt.error) {
        console.error("DineFlow runtime error:", evt.error);
      }
    });
    window.addEventListener("unhandledrejection", evt => {
      const reason = evt && evt.reason;
      const msg = reason && (reason.message || String(reason));
      console.warn("DineFlow unhandled promise rejection:", msg || reason);
    });
    initSplashScreen();
    const params = new URLSearchParams(window.location.search);
    const paramRestId = params.get("restaurant");
    const paramTable = (params.get("table") || "").trim().slice(0, 12);
    if (paramTable) {
      qrTableParam = paramTable;
      state.reviewerPrefs = { ...(state.reviewerPrefs || {}), table: paramTable };
      saveState();
    }
    if (paramRestId) {
      const cleanId = slugify(paramRestId);
      if (cleanId && !state.restaurants[cleanId]) {
        state.restaurants[cleanId] = {
          id: cleanId,
          name: cleanId.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()),
          isDemoSeeded: false,
          foods: [],
          reviews: [],
          statuses: {}
        };
      }
      if (cleanId) {
        state.activeRestaurantId = cleanId;
        qrCustomerLocked = true;
        saveState();
      }
    }
    applyBillRateParamsFromSearch(params);

    loadNotifPrefs();
    bindEvents();
    initV32Features();
    initInAppUpdater();
    renderAuthButton();
    renderCloudStrip();
    renderHeaderAndBadges();
    renderCategories();
    renderMenu();
    applyAppModeUi();

    const pageParam = (params.get("page") || params.get("mode") || "").toLowerCase();
    const notifViewParam = (params.get("notifView") || "").toLowerCase();
    if (qrCustomerLocked) {
      switchView("rate", { replace: true });
    } else if (pageParam === "qr") {
      switchView("qr", { replace: true });
    } else if (["insights", "orders", "owner-auth", "rate"].includes(notifViewParam)) {
      handleNotifViewJump(notifViewParam);
    } else {
      switchView("owner-auth", { replace: true });
    }
    try {
      window.history.replaceState({ dfNav: true, view: activeView, modal: null }, "", buildNavUrl(activeView));
    } catch (_) {}
    window.addEventListener("popstate", handlePopState);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", event => {
        if (event.data && event.data.type === "OPEN_VIEW") {
          handleNotifViewJump(event.data.view);
        }
      });
    }
    initCloudAuth();
    initPwa();
  }

  function initZoomLock() {
    if (window.__dfZoomLockBound) return;
    window.__dfZoomLockBound = true;

    // 1. Block two-finger pinch-to-zoom (Android Chrome, WebView, iOS Safari)
    document.addEventListener("touchstart", e => {
      if (e.touches && e.touches.length > 1) {
        e.preventDefault();
      }
    }, { passive: false });

    document.addEventListener("touchmove", e => {
      if ((e.touches && e.touches.length > 1) || (typeof e.scale === "number" && e.scale !== 1)) {
        e.preventDefault();
      }
    }, { passive: false });

    // 2. Block iOS/WebKit gesture zoom events
    ["gesturestart", "gesturechange", "gestureend"].forEach(evt => {
      document.addEventListener(evt, e => {
        e.preventDefault();
      }, { passive: false });
    });

    // 3. Block double-tap zoom on non-interactive surfaces (buttons/inputs use touch-action: manipulation so rapid taps like + qty still work)
    let lastTouchEndMs = 0;
    document.addEventListener("touchend", e => {
      const now = Date.now();
      const target = e.target;
      const isInteractive = target && typeof target.closest === "function" && target.closest(
        'button, a, input, select, textarea, label, summary, [role="button"], [data-view], [data-open-nutrition], [data-quick-rate], .inline-star-btn'
      );
      if (now - lastTouchEndMs <= 300 && !isInteractive && (!e.touches || e.touches.length === 0)) {
        e.preventDefault();
      }
      lastTouchEndMs = now;
    }, { passive: false });

    // 4. Block Ctrl/Cmd + mouse wheel or trackpad pinch zoom
    document.addEventListener("wheel", e => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    }, { passive: false });

    // 5. Block manual Ctrl/Cmd + (+ / - / = / 0) keyboard zoom
    document.addEventListener("keydown", e => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const zoomKeys = ["+", "-", "=", "_", "0"];
      const zoomCodes = ["Equal", "Minus", "NumpadAdd", "NumpadSubtract", "Digit0", "Numpad0"];
      if (zoomKeys.includes(e.key) || zoomCodes.includes(e.code)) {
        e.preventDefault();
      }
    });
  }

  // Native standalone Android WebView Back button bridge
  window.__dfHandleNativeBack = function () {
    try {
      if (closeTopmostModal()) {
        return "HANDLED";
      }
      if (activeView && activeView !== "rate") {
        window.history.back();
        return "HANDLED";
      }
      return "ROOT";
    } catch (_) {
      return "ROOT";
    }
  };

  function initTableServiceFlow() {
    const seenTableReqIds = new Set();

    const formatTableLabel = raw => {
      const t = String(raw || "").trim();
      if (!t || /^walk[\s-]?in$/i.test(t)) return "Walk-in";
      if (/^table\b/i.test(t)) return t;
      return `Table ${t}`;
    };

    const syncCustomerButtons = () => {
      const hasRest = Boolean(state.activeRestaurantId);
      const isCust = document.body?.getAttribute("data-app-mode") === "qr-customer";
      const waiterBtn = document.getElementById("callWaiterBtn");
      const billBtn = document.getElementById("requestBillBtn");
      if (waiterBtn) waiterBtn.hidden = !(hasRest && isCust);
      if (billBtn) billBtn.hidden = !(hasRest && isCust);
    };

    const closeTableServiceModal = () => {
      const m = document.getElementById("tableServiceModal");
      if (m) { m.hidden = true; m.setAttribute("aria-hidden", "true"); }
      syncBodyModalLock();
      popModalHistoryIfTop("tableServiceModal", { skipHistoryPop: true });
    };

    const openTableServiceModal = type => {
      if (!state.activeRestaurantId) return;
      const params = new URLSearchParams(window.location.search);
      const savedTable = (
        params.get("table") ||
        qrTableParam ||
        state.reviewerPrefs?.table ||
        localStorage.getItem("dineflow_last_table") ||
        ""
      ).trim();
      const savedName = (
        localStorage.getItem("dineflow_last_customer_name") ||
        state.reviewerPrefs?.name ||
        currentUser?.displayName ||
        ""
      ).trim();

      const modal = document.getElementById("tableServiceModal");
      const titleEl = document.getElementById("tableServiceTitle");
      const submitBtn = document.getElementById("treqSubmitBtn");
      const typeInp = document.getElementById("treqTypeInput");
      const tableInp = document.getElementById("treqTableInput");
      const nameInp = document.getElementById("treqNameInput");
      const noteInp = document.getElementById("treqNoteInput");

      if (!modal) return;
      if (typeInp) typeInp.value = type === "bill" ? "bill" : "waiter";
      if (titleEl) titleEl.textContent = type === "bill" ? "Request Bill" : "Call Waiter";
      if (submitBtn) submitBtn.textContent = type === "bill" ? "Request Bill" : "Call Waiter";
      if (tableInp) tableInp.value = /^walk[\s-]?in$/i.test(savedTable) ? "" : savedTable;
      if (nameInp) nameInp.value = savedName;
      if (noteInp) noteInp.value = "";

      modal.hidden = false;
      modal.setAttribute("aria-hidden", "false");
      syncBodyModalLock();
      pushModalHistory("tableServiceModal");
      setTimeout(() => {
        if (tableInp && !tableInp.value) tableInp.focus();
        else if (nameInp && !nameInp.value) nameInp.focus();
      }, 60);
    };

    document.getElementById("callWaiterBtn")?.addEventListener("click", () => openTableServiceModal("waiter"));
    document.getElementById("requestBillBtn")?.addEventListener("click", () => openTableServiceModal("bill"));
    document.getElementById("closeTableServiceModal")?.addEventListener("click", closeTableServiceModal);
    document.getElementById("cancelTableServiceBtn")?.addEventListener("click", closeTableServiceModal);
    document.getElementById("tableServiceModal")?.addEventListener("click", e => {
      if (e.target.id === "tableServiceModal") closeTableServiceModal();
    });

    document.getElementById("tableServiceForm")?.addEventListener("submit", async e => {
      e.preventDefault();
      if (!state.activeRestaurantId) return;
      const type = document.getElementById("treqTypeInput")?.value === "bill" ? "bill" : "waiter";
      const table = (document.getElementById("treqTableInput")?.value || "").trim().slice(0, 24);
      const customerName = (document.getElementById("treqNameInput")?.value || "").trim().slice(0, 60);
      const note = (document.getElementById("treqNoteInput")?.value || "").trim().slice(0, 120);
      if (!table) { showToast("Please enter your table number.", "info"); return; }
      if (!customerName) { showToast("Please enter your name.", "info"); return; }

      try {
        localStorage.setItem("dineflow_last_table", table);
        localStorage.setItem("dineflow_last_customer_name", customerName);
        if (state.reviewerPrefs) {
          state.reviewerPrefs.table = table;
          state.reviewerPrefs.name = customerName;
          saveState();
        }
      } catch (_) {}

      const submitBtn = document.getElementById("treqSubmitBtn");
      if (submitBtn) submitBtn.disabled = true;
      try {
        const res = await fetch("/api/table/request", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ restaurantId: state.activeRestaurantId, table, customerName, type, note })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          closeTableServiceModal();
          const tLabel = formatTableLabel(table);
          showToast(
            type === "bill"
              ? `Bill requested for ${tLabel} (${customerName})! Staff will bring it shortly.`
              : `Waiter called for ${tLabel} (${customerName})! Someone is on the way.`,
            "success"
          );
        } else {
          showToast(data.error || "Please wait a moment before trying again.", "info");
        }
      } catch (_) {
        showToast("Could not send request right now.", "error");
      } finally {
        if (submitBtn) setTimeout(() => { submitBtn.disabled = false; }, 2000);
      }
    });

    const renderOwnerRequestsBanner = requests => {
      const box = document.getElementById("ownerTableRequestsBanner");
      if (!box) return;
      if (!requests.length) {
        box.hidden = true;
        box.innerHTML = "";
        return;
      }
      box.hidden = false;
      box.innerHTML = `
        <strong style="color:#FFB547;">Live Table Requests (${requests.length})</strong>
        <div class="table-req-list">
          ${requests.map(r => {
            const tLabel = formatTableLabel(r.table);
            const cName = String(r.customerName || "Guest").trim() || "Guest";
            const minsAgo = r.createdAtMs ? `${Math.max(0, Math.floor((Date.now() - r.createdAtMs) / 60000))}m ago` : "";
            const metaParts = [`Customer: ${escapeHtml(cName)}`];
            if (r.note) metaParts.push(escapeHtml(r.note));
            if (minsAgo) metaParts.push(minsAgo);
            return `
            <div class="table-req-row">
              <div>
                <strong>${escapeHtml(r.type === "bill" ? "Bill Requested" : "Waiter Called")} · ${escapeHtml(tLabel)}</strong>
                <div class="rms-row-sub">${metaParts.join(" · ")}</div>
              </div>
              <button type="button" class="btn btn-sm btn-primary" data-resolve-treq="${escapeHtml(r.id)}">Done</button>
            </div>`;
          }).join("")}
        </div>
      `;
    };

    let polling = false;
    const pollOwnerRequests = async () => {
      if (polling || document.hidden || !state.activeRestaurantId || !isCurrentUserOwner(state.activeRestaurantId)) return;
      polling = true;
      try {
        const token = await getCurrentUserIdToken();
        if (!token) return;
        const res = await fetch(`/api/table/requests?restaurantId=${encodeURIComponent(state.activeRestaurantId)}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        const list = Array.isArray(data.requests) ? data.requests : [];
        let hasNew = false;
        list.forEach(r => {
          if (r.id && !seenTableReqIds.has(r.id)) {
            seenTableReqIds.add(r.id);
            hasNew = true;
          }
        });
        renderOwnerRequestsBanner(list);
        if (hasNew && seenTableReqIds.size >= list.length && list.length > 0) {
          const newest = list[0];
          const tLabel = formatTableLabel(newest.table);
          const cName = String(newest.customerName || "Guest").trim() || "Guest";
          const isBill = newest.type === "bill";
          const pushed = pushNotification({
            type: "table",
            title: isBill ? `Bill Requested · ${tLabel}` : `Waiter Called · ${tLabel}`,
            body: `Customer: ${cName}${newest.note ? ` · ${newest.note}` : ""}`,
            view: "orders",
            tag: `foodrate-table-${newest.id}`
          });
          if (pushed) {
            showToast(
              isBill
                ? `Bill requested at ${tLabel} — ${cName}`
                : `Waiter called at ${tLabel} — ${cName}`,
              "info"
            );
          }
        }
      } catch (_) {}
      finally { polling = false; }
    };

    document.addEventListener("click", async e => {
      const btn = e.target.closest("[data-resolve-treq]");
      if (!btn) return;
      const id = btn.getAttribute("data-resolve-treq");
      btn.disabled = true;
      try {
        const token = await getCurrentUserIdToken();
        if (!token) return;
        const res = await fetch("/api/table/requests/resolve", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ id })
        });
        if (res.ok) {
          showToast("Table request marked done.", "success");
          pollOwnerRequests();
        }
      } catch (_) {}
      finally { btn.disabled = false; }
    });

    setInterval(() => {
      syncCustomerButtons();
      pollOwnerRequests();
    }, 8000);
    setTimeout(() => { syncCustomerButtons(); pollOwnerRequests(); }, 1800);
  }

  initZoomLock();
  init();
  initTableServiceFlow();
})();
