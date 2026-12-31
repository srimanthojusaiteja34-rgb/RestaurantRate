// ================================================================
// DineFlow RMS — Multilingual & Localization Engine
// Supports 10 Languages: EN, TE, HI, TA, KN, ML, MR, BN, GU, PA
// Plus Date, Time, Currency & Number Format preferences
// ================================================================

const LANG_STORAGE_KEY = "dineflow_language_v1";
const LOCALE_PREFS_KEY = "dineflow_locale_prefs_v1";

export const SUPPORTED_LANGUAGES = [
  { code: "en", label: "English", native: "English" },
  { code: "te", label: "Telugu", native: "తెలుగు" },
  { code: "hi", label: "Hindi", native: "हिन्दी" },
  { code: "ta", label: "Tamil", native: "தமிழ்" },
  { code: "kn", label: "Kannada", native: "ಕನ್ನಡ" },
  { code: "ml", label: "Malayalam", native: "മലയാളം" },
  { code: "mr", label: "Marathi", native: "मराठी" },
  { code: "bn", label: "Bengali", native: "বাংলা" },
  { code: "gu", label: "Gujarati", native: "ગુજરાતી" },
  { code: "pa", label: "Punjabi", native: "ਪੰਜਾਬੀ" }
];

export const DICT = {
  en: {
    nav_rate: "Rate", nav_orders: "Orders", nav_menu: "Menu", nav_insights: "Insights",
    nav_discover: "Discover", nav_map: "Map", nav_favorites: "Favorites", nav_qr: "QR & Setup",
    nav_pos: "POS & Billing", nav_inventory: "Inventory", nav_expenses: "Expenses",
    nav_customers: "Customers", nav_tables: "Tables", nav_staff: "Staff & Roles",
    nav_customize: "Design Studio", nav_backups: "Security & Backup",
    pos_title: "Smart POS & Billing",
    pos_subtitle: "Create Dine-in, Takeaway & Delivery bills with GST, discounts, split methods & instant stock sync.",
    pos_generate_bill: "Generate Bill & Checkout", pos_clear_ticket: "Clear Ticket",
    pos_billing_history: "Billing History & Refunds", pos_order_type: "Order Type",
    pos_dine_in: "Dine-in", pos_takeaway: "Takeaway", pos_delivery: "Delivery",
    pos_subtotal: "Subtotal", pos_discount: "Discount", pos_gst: "GST / Tax", pos_grand_total: "Grand Total",
    pos_print_invoice: "Print / Save PDF", pos_download_invoice: "Download Invoice", pos_refund_bill: "Refund / Cancel",
    orders_kds_mode: "Kitchen Display (KDS)", orders_list_mode: "Order Queue",
    inv_title: "Inventory & Stock Management",
    inv_subtitle: "Track raw materials, recipes, low-stock alerts, suppliers, purchases & wastage.",
    inv_add_item: "Add Stock Item", inv_low_stock: "Low Stock Alerts",
    inv_suppliers: "Suppliers", inv_recipes: "Dish Recipes", inv_movements: "Stock Movements",
    exp_title: "Expense Management & P&L",
    exp_subtitle: "Record daily rent, electricity, salaries, purchases & compute estimated profit and loss.",
    exp_add: "Record Expense",
    cust_title: "Customer CRM & Loyalty",
    cust_subtitle: "Customer profiles, order history, loyalty points, rewards & privacy-protected contacts.",
    tbl_title: "Table & Reservation Management",
    tbl_subtitle: "Manage floor tables, live occupancy, table orders & guest reservations.",
    staff_title: "Staff & Role-Based Access",
    staff_subtitle: "Configure Super Admin, Restaurant Admin, Manager, Cashier & Kitchen Staff permissions + activity logs.",
    cust_ui_title: "Ultimate Admin Design Studio",
    cust_ui_subtitle: "35+ themes, backgrounds, 40+ colors, typography, cards, layouts, widgets, animations & live device preview.",
    sec_title: "Backup & Data Security",
    sec_subtitle: "Automatic & manual JSON backups, restore, role-based access & activity audit logs.",
    lang_label: "App Language", btn_save: "Save", btn_reset: "Reset",
    btn_export_csv: "Export Excel (CSV)", btn_export_pdf: "Export PDF (Print)",
    share_app: "Share DineFlow App",
    status_paid: "PAID", status_unpaid: "UNPAID", status_refunded: "REFUNDED", status_cancelled: "CANCELLED"
  },
  te: {
    nav_rate: "రేటింగ్", nav_orders: "ఆర్డర్లు", nav_menu: "మెనూ", nav_insights: "విశ్లేషణ",
    nav_discover: "అన్వేషించు", nav_map: "మ్యాప్", nav_favorites: "ఇష్టమైనవి", nav_qr: "QR & సెటప్",
    nav_pos: "POS & బిల్లింగ్", nav_inventory: "స్టాక్ & ఇన్వెంటరీ", nav_expenses: "ఖర్చులు",
    nav_customers: "కస్టమర్లు", nav_tables: "టేబుళ్లు", nav_staff: "సిబ్బంది & పాత్రలు",
    nav_customize: "డిజైన్ స్టూడియో", nav_backups: "భద్రత & బ్యాకప్",
    pos_title: "స్మార్ట్ POS & బిల్లింగ్",
    pos_subtitle: "GST, డిస్కౌంట్లు, నగదు/UPI/కార్డ్ & ఆటో స్టాక్ అప్‌డేట్‌తో బిల్లులు రూపొందించండి.",
    pos_generate_bill: "బిల్లు రూపొందించు", pos_clear_ticket: "టికెట్ క్లియర్",
    pos_billing_history: "బిల్లింగ్ చరిత్ర & రీఫండ్‌లు", pos_order_type: "ఆర్డర్ రకం",
    pos_dine_in: "డైన్-ఇన్", pos_takeaway: "టేక్‌అవే", pos_delivery: "డెలివరీ",
    pos_subtotal: "ఉప మొత్తం", pos_discount: "డిస్కౌంట్", pos_gst: "GST / పన్ను", pos_grand_total: "మొత్తం బిల్లు",
    pos_print_invoice: "ప్రింట్ / PDF సేవ్", pos_download_invoice: "ఇన్వాయిస్ డౌన్‌లోడ్", pos_refund_bill: "రీఫండ్ / రద్దు",
    orders_kds_mode: "కిచెన్ డిస్ప్లే (KDS)", orders_list_mode: "ఆర్డర్ క్యూ",
    inv_title: "ఇన్వెంటరీ & స్టాక్ నిర్వహణ",
    inv_subtitle: "సరుకులు, తక్కువ స్టాక్ అలర్ట్‌లు, సరఫరాదారులు, కొనుగోళ్లు & వృథా ట్రాక్ చేయండి.",
    inv_add_item: "స్టాక్ ఐటమ్ జోడించు", inv_low_stock: "తక్కువ స్టాక్ అలర్ట్‌లు",
    inv_suppliers: "సరఫరాదారులు", inv_recipes: "డిష్ రెసిపీలు", inv_movements: "స్టాక్ కదలికలు",
    exp_title: "ఖర్చుల నిర్వహణ & లాభనష్టాలు",
    exp_subtitle: "అద్దె, కరెంట్, జీతాలు, కొనుగోళ్లు నమోదు చేసి నికర లాభం లెక్కించండి.",
    exp_add: "ఖర్చు నమోదు చేయి",
    cust_title: "కస్టమర్ CRM & లాయల్టీ",
    cust_subtitle: "కస్టమర్ ప్రొఫైళ్లు, ఆర్డర్ చరిత్ర, లాయల్టీ పాయింట్లు & రివార్డులు.",
    tbl_title: "టేబుల్ & రిజర్వేషన్ నిర్వహణ",
    tbl_subtitle: "టేబుల్ అమరిక, ఖాళీ/ఆక్రమిత స్థితి, ఆర్డర్లు & రిజర్వేషన్లు.",
    staff_title: "సిబ్బంది & అధికారాల నిర్వహణ",
    staff_subtitle: "సూపర్ అడ్మిన్, మేనేజర్, క్యాషియర్ & కిచెన్ సిబ్బంది అధికారాలు.",
    cust_ui_title: "అల్టిమేట్ అడ్మిన్ డిజైన్ స్టూడియో",
    cust_ui_subtitle: "35+ థీమ్‌లు, బ్యాక్‌గ్రౌండ్‌లు, రంగులు, ఫాంట్లు, లేఅవుట్ & లైవ్ ప్రివ్యూ.",
    sec_title: "బ్యాకప్ & డేటా భద్రత",
    sec_subtitle: "ఆటోమేటిక్ & మాన్యువల్ బ్యాకప్‌లు, రీస్టోర్ & యాక్టివిటీ లాగ్‌లు.",
    lang_label: "యాప్ భాష", btn_save: "సేవ్ చేయి", btn_reset: "రీసెట్",
    btn_export_csv: "Excel (CSV) ఎగుమతి", btn_export_pdf: "PDF ప్రింట్",
    share_app: "యాప్ షేర్ చేయండి",
    status_paid: "చెల్లించబడింది", status_unpaid: "చెల్లించాల్సి ఉంది", status_refunded: "రీఫండ్ అయింది", status_cancelled: "రద్దు చేయబడింది"
  },
  hi: {
    nav_rate: "रेटिंग", nav_orders: "ऑर्डर", nav_menu: "मेनू", nav_insights: "विश्लेषण",
    nav_discover: "खोजें", nav_map: "मैप", nav_favorites: "पसंदीदा", nav_qr: "QR और सेटअप",
    nav_pos: "POS और बिलिंग", nav_inventory: "इन्वेंटरी", nav_expenses: "खर्च",
    nav_customers: "ग्राहक", nav_tables: "टेबल", nav_staff: "स्टाफ और भूमिकाएँ",
    nav_customize: "डिज़ाइन स्टूडियो", nav_backups: "सुरक्षा और बैकअप",
    pos_title: "स्मार्ट POS और बिलिंग",
    pos_subtitle: "GST, छूट, नकद/UPI/कार्ड और ऑटो स्टॉक अपडेट के साथ बिल बनाएँ।",
    pos_generate_bill: "बिल बनाएँ और भुगतान करें", pos_clear_ticket: "टिकट साफ़ करें",
    pos_billing_history: "बिलिंग इतिहास और रिफंड", pos_order_type: "ऑर्डर प्रकार",
    pos_dine_in: "डाइन-इन", pos_takeaway: "टेकअवे", pos_delivery: "डिलीवरी",
    pos_subtotal: "उप-योग", pos_discount: "छूट", pos_gst: "GST / कर", pos_grand_total: "कुल बिल",
    pos_print_invoice: "प्रिंट / PDF सेव", pos_download_invoice: "इनवॉइस डाउनलोड", pos_refund_bill: "रिफंड / रद्द करें",
    orders_kds_mode: "किचन डिस्प्ले (KDS)", orders_list_mode: "ऑर्डर कतार",
    inv_title: "इन्वेंटरी और स्टॉक प्रबंधन",
    inv_subtitle: "कच्चा माल, कम-स्टॉक अलर्ट, सप्लायर, खरीद और बर्बादी ट्रैक करें।",
    inv_add_item: "स्टॉक आइटम जोड़ें", inv_low_stock: "कम स्टॉक अलर्ट",
    inv_suppliers: "सप्लायर", inv_recipes: "डिश रेसिपी", inv_movements: "स्टॉक मूवमेंट",
    exp_title: "खर्च प्रबंधन और लाभ-हानि",
    exp_subtitle: "किराया, बिजली, वेतन, खरीद दर्ज करें और अनुमानित लाभ निकालें।",
    exp_add: "खर्च दर्ज करें",
    cust_title: "ग्राहक CRM और लॉयल्टी",
    cust_subtitle: "ग्राहक प्रोफाइल, ऑर्डर इतिहास, लॉयल्टी पॉइंट्स और रिवॉर्ड्स।",
    tbl_title: "टेबल और आरक्षण प्रबंधन",
    tbl_subtitle: "टेबल व्यवस्था, उपलब्धता, टेबल ऑर्डर और बुकिंग प्रबंधित करें।",
    staff_title: "स्टाफ और रोल-आधारित एक्सेस",
    staff_subtitle: "सुपर एडमिन, मैनेजर, कैशियर और किचन स्टाफ अनुमतियाँ व लॉग।",
    cust_ui_title: "अल्टीमेट एडमिन डिज़ाइन स्टूडियो",
    cust_ui_subtitle: "35+ थीम, बैकग्राउंड, रंग, फ़ॉन्ट, लेआउट, विजेट और लाइव प्रीव्यू।",
    sec_title: "बैकअप और डेटा सुरक्षा",
    sec_subtitle: "स्वचालित और मैन्युअल JSON बैकअप, रिस्टोर और गतिविधि लॉग।",
    lang_label: "ऐप भाषा", btn_save: "सहेजें", btn_reset: "रीसेट",
    btn_export_csv: "Excel (CSV) निर्यात", btn_export_pdf: "PDF प्रिंट",
    share_app: "ऐप शेयर करें",
    status_paid: "भुगतान पूर्ण", status_unpaid: "बकाया", status_refunded: "रिफंड", status_cancelled: "रद्द"
  },
  ta: {
    nav_rate: "மதிப்பீடு", nav_orders: "ஆர்டர்கள்", nav_menu: "மெனு", nav_insights: "பகுப்பாய்வு",
    nav_discover: "தேடு", nav_map: "வரைபடம்", nav_favorites: "விருப்பம்", nav_qr: "QR & அமைப்பு",
    nav_pos: "POS & பில்லிங்", nav_inventory: "சரக்கு", nav_expenses: "செலவுகள்",
    nav_customers: "வாடிக்கையாளர்கள்", nav_tables: "மேசைகள்", nav_staff: "ஊழியர்கள்",
    nav_customize: "டிசைன் ஸ்டுடியோ", nav_backups: "பாதுகாப்பு & காப்பு",
    pos_title: "ஸ்மார்ட் POS & பில்லிங்", cust_ui_title: "அட்மின் டிசைன் ஸ்டுடியோ",
    lang_label: "மொழி", btn_save: "சேமி", btn_reset: "மீட்டமை",
    btn_export_csv: "Excel (CSV)", btn_export_pdf: "PDF அச்சிடு", share_app: "பயன்பாட்டைப் பகிர்"
  },
  kn: {
    nav_rate: "ರೇಟಿಂಗ್", nav_orders: "ಆರ್ಡರ್‌ಗಳು", nav_menu: "ಮೆನು", nav_insights: "ವಿಶ್ಲೇಷಣೆ",
    nav_discover: "ಹುಡುಕಿ", nav_map: "ನಕ್ಷೆ", nav_favorites: "ಮೆಚ್ಚಿನವು", nav_qr: "QR & ಸೆಟಪ್",
    nav_pos: "POS & ಬಿಲ್ಲಿಂಗ್", nav_inventory: "ದಾಸ್ತಾನು", nav_expenses: "ವೆಚ್ಚಗಳು",
    nav_customers: "ಗ್ರಾಹಕರು", nav_tables: "ಟೇಬಲ್‌ಗಳು", nav_staff: "ಸಿಬ್ಬಂದಿ & ಪಾತ್ರಗಳು",
    nav_customize: "ಡಿಸೈನ್ ಸ್ಟುಡಿಯೋ", nav_backups: "ಭದ್ರತೆ & ಬ್ಯಾಕಪ್",
    pos_title: "ಸ್ಮಾರ್ಟ್ POS & ಬಿಲ್ಲಿಂಗ್", cust_ui_title: "ಅಡ್ಮಿನ್ ಡಿಸೈನ್ ಸ್ಟುಡಿಯೋ",
    lang_label: "ಭಾಷೆ", btn_save: "ಉಳಿಸಿ", btn_reset: "ಮರುಹೊಂದಿಸಿ",
    btn_export_csv: "Excel (CSV)", btn_export_pdf: "PDF ಪ್ರಿಂಟ್", share_app: "ಆ್ಯಪ್ ಹಂಚಿಕೊಳ್ಳಿ"
  },
  ml: {
    nav_rate: "റേറ്റിംഗ്", nav_orders: "ഓർഡറുകൾ", nav_menu: "മെനു", nav_insights: "അനലിറ്റിക്സ്",
    nav_discover: "കണ്ടെത്തുക", nav_map: "മാപ്പ്", nav_favorites: "പ്രിയപ്പെട്ടവ", nav_qr: "QR & സെറ്റപ്പ്",
    nav_pos: "POS & ബില്ലിംഗ്", nav_inventory: "സ്റ്റോക്ക്", nav_expenses: "ചെലവുകൾ",
    nav_customers: "ഉപഭോക്താക്കൾ", nav_tables: "ടേബിളുകൾ", nav_staff: "സ്റ്റാഫ്",
    nav_customize: "ഡിസൈൻ സ്റ്റുഡിയോ", nav_backups: "ബാക്കപ്പ് & സുരക്ഷ",
    pos_title: "സ്മാർട്ട് POS & ബില്ലിംഗ്", cust_ui_title: "അഡ്മിൻ ഡിസൈൻ സ്റ്റുഡിയോ",
    lang_label: "ഭാഷ", btn_save: "സേവ്", btn_reset: "റീസെറ്റ്",
    btn_export_csv: "Excel (CSV)", btn_export_pdf: "PDF പ്രിന്റ്", share_app: "ആപ്പ് പങ്കിടുക"
  },
  mr: {
    nav_rate: "रेटिंग", nav_orders: "ऑर्डर", nav_menu: "मेनू", nav_insights: "विश्लेषण",
    nav_discover: "शोधा", nav_map: "नकाशा", nav_favorites: "आवडते", nav_qr: "QR व सेटअप",
    nav_pos: "POS व बिलिंग", nav_inventory: "इन्व्हेंटरी", nav_expenses: "खर्च",
    nav_customers: "ग्राहक", nav_tables: "टेबल", nav_staff: "कर्मचारी",
    nav_customize: "डिझाइन स्टुडिओ", nav_backups: "सुरक्षा व बॅकअप",
    pos_title: "स्मार्ट POS व बिलिंग", cust_ui_title: "अ‍ॅडमिन डिझाइन स्टुडिओ",
    lang_label: "भाषा", btn_save: "जतन करा", btn_reset: "रीसेट",
    btn_export_csv: "Excel (CSV)", btn_export_pdf: "PDF प्रिंट", share_app: "अ‍ॅप शेअर करा"
  },
  bn: {
    nav_rate: "রেটিং", nav_orders: "অর্ডার", nav_menu: "মেনু", nav_insights: "বিশ্লেষণ",
    nav_discover: "খুঁজুন", nav_map: "মানচিত্র", nav_favorites: "পছন্দের", nav_qr: "QR ও সেটআপ",
    nav_pos: "POS ও বিলিং", nav_inventory: "ইনভেন্টরি", nav_expenses: "খরচ",
    nav_customers: "গ্রাহক", nav_tables: "টেবিল", nav_staff: "স্টাফ",
    nav_customize: "ডিজাইন স্টুডিও", nav_backups: "নিরাপত্তা ও ব্যাকআপ",
    pos_title: "স্মার্ট POS ও বিলিং", cust_ui_title: "অ্যাডমিন ডিজাইন স্টুডিও",
    lang_label: "ভাষা", btn_save: "সংরক্ষণ", btn_reset: "রিসেট",
    btn_export_csv: "Excel (CSV)", btn_export_pdf: "PDF প্রিন্ট", share_app: "অ্যাপ শেয়ার করুন"
  },
  gu: {
    nav_rate: "રેટિંગ", nav_orders: "ઓર્ડર", nav_menu: "મેનુ", nav_insights: "વિશ્લેષણ",
    nav_discover: "શોધો", nav_map: "નકશો", nav_favorites: "મનપસંદ", nav_qr: "QR અને સેટઅપ",
    nav_pos: "POS અને બિલિંગ", nav_inventory: "ઇન્વેન્ટરી", nav_expenses: "ખર્ચ",
    nav_customers: "ગ્રાહકો", nav_tables: "ટેબલ", nav_staff: "સ્ટાફ",
    nav_customize: "ડિઝાઇન સ્ટુડિયો", nav_backups: "સુરક્ષા અને બેકઅપ",
    pos_title: "સ્માર્ટ POS અને બિલિંગ", cust_ui_title: "એડમિન ડિઝાઇન સ્ટુડિયો",
    lang_label: "ભાષા", btn_save: "સાચવો", btn_reset: "રીસેટ",
    btn_export_csv: "Excel (CSV)", btn_export_pdf: "PDF પ્રિન્ટ", share_app: "એપ શેર કરો"
  },
  pa: {
    nav_rate: "ਰੇਟਿੰਗ", nav_orders: "ਆਰਡਰ", nav_menu: "ਮੇਨੂ", nav_insights: "ਵਿਸ਼ਲੇਸ਼ਣ",
    nav_discover: "ਖੋਜੋ", nav_map: "ਨਕਸ਼ਾ", nav_favorites: "ਮਨਪਸੰਦ", nav_qr: "QR ਅਤੇ ਸੈੱਟਅੱਪ",
    nav_pos: "POS ਅਤੇ ਬਿਲਿੰਗ", nav_inventory: "ਸਟਾਕ", nav_expenses: "ਖਰਚੇ",
    nav_customers: "ਗਾਹਕ", nav_tables: "ਟੇਬਲ", nav_staff: "ਸਟਾਫ",
    nav_customize: "ਡਿਜ਼ਾਈਨ ਸਟੂਡੀਓ", nav_backups: "ਸੁਰੱਖਿਆ ਅਤੇ ਬੈਕਅੱਪ",
    pos_title: "ਸਮਾਰਟ POS ਅਤੇ ਬਿਲਿੰਗ", cust_ui_title: "ਐਡਮਿਨ ਡਿਜ਼ਾਈਨ ਸਟੂਡੀਓ",
    lang_label: "ਭਾਸ਼ਾ", btn_save: "ਸੇਵ ਕਰੋ", btn_reset: "ਰੀਸੈੱਟ",
    btn_export_csv: "Excel (CSV)", btn_export_pdf: "PDF ਪ੍ਰਿੰਟ", share_app: "ਐਪ ਸ਼ੇਅਰ ਕਰੋ"
  }
};

export function getLang() {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved && DICT[saved]) return saved;
  } catch (_) {}
  return "en";
}

export function setLang(code) {
  const safe = DICT[code] ? code : "en";
  try {
    localStorage.setItem(LANG_STORAGE_KEY, safe);
  } catch (_) {}
  document.documentElement.setAttribute("lang", safe);
  applyI18n();
  return safe;
}

export function t(key, fallback = "") {
  const lang = getLang();
  return (DICT[lang] && DICT[lang][key]) || DICT.en[key] || fallback || key;
}

export function applyI18n(root = document) {
  if (!root || !root.querySelectorAll) return;
  const nodes = root.querySelectorAll("[data-i18n]");
  nodes.forEach(el => {
    const key = el.getAttribute("data-i18n");
    if (!key) return;
    const translated = t(key, el.textContent);
    if (translated) el.textContent = translated;
  });
}

export function getLocalePrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCALE_PREFS_KEY) || "{}");
    return {
      dateFormat: raw.dateFormat || "dd-mm-yyyy",
      timeFormat: raw.timeFormat || "12h",
      currency: raw.currency || "INR",
      numberFormat: raw.numberFormat || "en-IN"
    };
  } catch (_) {
    return { dateFormat: "dd-mm-yyyy", timeFormat: "12h", currency: "INR", numberFormat: "en-IN" };
  }
}

export function saveLocalePrefs(prefs) {
  const merged = { ...getLocalePrefs(), ...(prefs || {}) };
  try {
    localStorage.setItem(LOCALE_PREFS_KEY, JSON.stringify(merged));
  } catch (_) {}
  return merged;
}

export function formatMoney(amount) {
  const prefs = getLocalePrefs();
  const symMap = { INR: "₹", USD: "$", EUR: "€", GBP: "£" };
  const sym = symMap[prefs.currency] || "₹";
  const num = Number(amount) || 0;
  try {
    return `${sym}${num.toLocaleString(prefs.numberFormat || "en-IN", { maximumFractionDigits: 2 })}`;
  } catch (_) {
    return `${sym}${num}`;
  }
}
