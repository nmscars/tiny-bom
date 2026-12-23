// City names: tidy spellings for what the airport board sends, and Devanagari for Hindi and Marathi.
const FIX = {
  Dzhabalpur: "Jabalpur", Dzhaysalmer: "Jaisalmer", Naqpur: "Nagpur", Vidzhayavada: "Vijayawada", Allahabad: "Prayagraj",
  "An-Nadzhaf": "Najaf", Deli: "New Delhi", "Frankfurt-am-Main": "Frankfurt", "Mahe Island": "Mahé", "Aylinglapalap-Aylend": null,
  Mopa: "Goa (Mopa)", "Vasco da Gama": "Goa (Dabolim)", Dabolim: "Goa (Dabolim)",
  Gannavaram: "Vijayawada", Bangalore: "Bengaluru", Mangalore: "Mangaluru", Trivandrum: "Thiruvananthapuram", Calicut: "Kozhikode", Cochin: "Kochi", Delhi: "New Delhi", Baroda: "Vadodara", Benares: "Varanasi", Male: "Malé",
};
const FIX_ANY_CASE = new Map(Object.entries(FIX).map(([k, v]) => [k.toLowerCase(), v]));
export const tidyCity = (name) => { const k = String(name ?? "").trim().toLowerCase(); return FIX_ANY_CASE.has(k) ? FIX_ANY_CASE.get(k) ?? name : name; };
// Cities with two airports: tell them apart by the airport itself.
export const AIRPORT_CITY = { VOGO: "Goa (Dabolim)", VOGA: "Goa (Mopa)", VABB: "Mumbai" };

const DEV = {
  Mumbai: "मुंबई", "New Delhi": "नई दिल्ली", Delhi: "दिल्ली", Kolkata: "कोलकाता", Chennai: "चेन्नई", Bengaluru: "बेंगलुरु", Hyderabad: "हैदराबाद", Ahmedabad: "अहमदाबाद",
  Jaipur: "जयपुर", Lucknow: "लखनऊ", Nagpur: "नागपुर", "Goa (Mopa)": "गोवा (मोपा)", "Goa (Dabolim)": "गोवा (दाबोलिम)", Goa: "गोवा", Kochi: "कोच्चि", Amritsar: "अमृतसर",
  Prayagraj: "प्रयागराज", Bhopal: "भोपाल", Bhubaneswar: "भुवनेश्वर", Bhuj: "भुज", Kozhikode: "कोझिकोड", Chandigarh: "चंडीगढ़", Coimbatore: "कोयंबटूर", Dehradun: "देहरादून",
  Deoghar: "देवघर", Jabalpur: "जबलपुर", Jaisalmer: "जैसलमेर", Ghaziabad: "गाज़ियाबाद", Gorakhpur: "गोरखपुर", Guwahati: "गुवाहाटी", Gwalior: "ग्वालियर", Hubli: "हुबली",
  Indore: "इंदौर", Jammu: "जम्मू", Jamnagar: "जामनगर", Jodhpur: "जोधपुर", Kanpur: "कानपुर", Madurai: "मदुरै", Mangaluru: "मंगलुरु", Patna: "पटना", "Port Blair": "पोर्ट ब्लेयर",
  Raipur: "रायपुर", Rajahmundry: "राजमुंदरी", Rajkot: "राजकोट", Ranchi: "रांची", Siliguri: "सिलीगुड़ी", Srinagar: "श्रीनगर", Tiruchirappally: "तिरुचिरापल्ली",
  Thiruvananthapuram: "तिरुवनंतपुरम", Udaipur: "उदयपुर", Vadodara: "वडोदरा", Varanasi: "वाराणसी", Vijayawada: "विजयवाड़ा", Visakhapatnam: "विशाखापत्तनम",
  Dubai: "दुबई", "Abu Dhabi": "अबू धाबी", Sharjah: "शारजाह", Doha: "दोहा", Muscat: "मस्कट", Manama: "मनामा", Riyadh: "रियाद", Jeddah: "जेद्दा", Najaf: "नजफ़", Istanbul: "इस्तांबुल",
  London: "लंदन", Frankfurt: "फ्रैंकफर्ट", "New York": "न्यूयॉर्क", Singapore: "सिंगापुर", Bangkok: "बैंकॉक", Phuket: "फुकेत", Hanoi: "हनोई", Jakarta: "जकार्ता", Tokyo: "टोक्यो",
  Colombo: "कोलंबो", Kathmandu: "काठमांडू", Dhaka: "ढाका", "Malé": "माले", "Mahé": "माहे", "Port Louis": "पोर्ट लुई", Nairobi: "नैरोबी", "Addis Ababa": "अदीस अबाबा", "Dar es Salaam": "दार एस सलाम",
};
Object.assign(DEV, { "Adampur": "आदमपुर", "Daman": "दमन", "Darbhanga": "दरभंगा", "Durgapur": "दुर्गापुर", "Ho Chi Minh City": "हो ची मिन्ह सिटी", "Kannur": "कन्नूर", "Kolhapur": "कोल्हापुर", "Kuala Lumpur": "कुआलालंपुर", "Kuwait City": "कुवैत सिटी", "Mundra": "मुंद्रा", "Munich": "म्यूनिख", Bangalore: DEV.Bengaluru, Trivandrum: DEV.Thiruvananthapuram, Calicut: DEV.Kozhikode, Mangalore: DEV.Mangaluru });
const MR = { Kolhapur: "कोल्हापूर", Adampur: "आदमपूर", Durgapur: "दुर्गापूर", "New Delhi": "नवी दिल्ली", Nagpur: "नागपूर", Jaipur: "जयपूर", Kochi: "कोची", Chandigarh: "चंदीगड", Indore: "इंदूर", Raipur: "रायपूर", Jodhpur: "जोधपूर", Udaipur: "उदयपूर", Kanpur: "कानपूर", Jabalpur: "जबलपूर", Gorakhpur: "गोरखपूर", Vijayawada: "विजयवाडा", Singapore: "सिंगापूर", Siliguri: "सिलिगुडी" };
export const cityIn = (lang, name) => (lang === "mr" && MR[name]) || (lang !== "en" && DEV[name]) || name;
