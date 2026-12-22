// On-page words in English, Hindi and Marathi. The longer explanations on a
// plane's card stay in English. t("from {c}", { c: "Delhi" }) fills the gaps.
const HI = {
  "A small live model of Mumbai airport. The planes are real. Tap one to see where it's off to.": "मुंबई हवाई अड्डे का एक छोटा लाइव मॉडल। विमान असली हैं। किसी पर टैप करें और देखें कि वह कहाँ जा रहा है।",
  Labels: "नाम", Turn: "घुमाएँ", Night: "रात", Day: "दिन", Reset: "रीसेट", "How we know": "जानकारी का स्रोत", More: "और", Flights: "उड़ानें",
  Arrivals: "आगमन", Departures: "प्रस्थान", "On ground": "ज़मीन पर", Other: "अन्य", Board: "बोर्ड",
  Follow: "साथ चलें", Details: "विवरण", Less: "कम", Share: "शेयर", Alert: "सूचना", "Alert on": "सूचना चालू",
  "Whole airport": "पूरा हवाई अड्डा", "Explore Terminal 2": "टर्मिनल 2 देखें", "Terminal 1": "टर्मिनल 1",
  "View main runway": "मुख्य रनवे", "Runway crossing": "रनवे क्रॉसिंग", Apron: "एप्रन", Approach: "लैंडिंग की राह",
  Spotter: "स्पॉटर", Tower: "टावर", "Show me a plane →": "कोई विमान दिखाएँ →",
  Aircraft: "विमान", Registration: "पंजीकरण", "Recent flight legs": "हाल की उड़ानें", Altitude: "ऊँचाई", Speed: "गति",
  "Climb / descent": "चढ़ाई / उतराई", Heading: "दिशा", "From BOM": "BOM से दूरी", Squawk: "स्क्वॉक", "On the ground": "ज़मीन पर",
  "from {c}": "{c} से", "to {c}": "{c} की ओर",
  Landed: "उतर गया", Departed: "रवाना", Cancelled: "रद्द", Boarding: "बोर्डिंग", "Gate closed": "गेट बंद", Delayed: "देरी",
  "Landing soon": "जल्द उतरेगा", "Due now": "अभी अपेक्षित", "On time": "समय पर", "{d} late": "{d} देर",
  "Today at Mumbai": "आज मुंबई में", "since {t}": "{t} से", "Landed so far": "अब तक उतरे", "Taken off so far": "अब तक उड़े",
  "Busiest airline": "सबसे व्यस्त एयरलाइन", flights: "उड़ानें", "Biggest plane": "सबसे बड़ा विमान", "Furthest flight": "सबसे दूर की उड़ान",
  "Alert me when it lands": "उतरने पर मुझे बताएँ",
  "We'll tell you when {f} lands. Keep this tab open.": "{f} के उतरते ही हम आपको बताएँगे। यह टैब खुला रखें।",
  "Alert cancelled for {f}.": "{f} की सूचना रद्द।",
  "{f} has landed at Mumbai.": "{f} मुंबई में उतर गया है।",
  "{f} has reached its gate.": "{f} अपने गेट पर पहुँच गया है।",
  "Looking for planes…": "विमान खोज रहे हैं…",
  "Nobody within 10 km of landing right now. The sky is having a quiet moment.": "अभी 10 किमी के भीतर कोई विमान उतरने वाला नहीं है। आसमान कुछ देर शांत है।",
  "No departures climbing out right now. We wave them off at 5,000 ft.": "अभी कोई विमान उड़ान भरकर ऊपर नहीं जा रहा। 5,000 फ़ुट पर हम उन्हें विदा कर देते हैं।",
  "No other aircraft are passing overhead right now.": "अभी ऊपर से कोई और विमान नहीं गुज़र रहा।",
  "Nothing on the ground is broadcasting right now.": "अभी ज़मीन पर कोई विमान सिग्नल नहीं भेज रहा।",
};
const MR = {
  "A small live model of Mumbai airport. The planes are real. Tap one to see where it's off to.": "मुंबई विमानतळाचे एक छोटे लाइव्ह मॉडेल. विमाने खरी आहेत. कोणत्याही विमानावर टॅप करा आणि ते कुठे जात आहे ते पाहा.",
  Labels: "नावे", Turn: "फिरवा", Night: "रात्र", Day: "दिवस", Reset: "रीसेट", "How we know": "माहितीचा स्रोत", More: "अधिक", Flights: "उड्डाणे",
  Arrivals: "आगमन", Departures: "प्रस्थान", "On ground": "जमिनीवर", Other: "इतर", Board: "बोर्ड",
  Follow: "मागोवा", Details: "तपशील", Less: "कमी", Share: "शेअर", Alert: "सूचना", "Alert on": "सूचना सुरू",
  "Whole airport": "संपूर्ण विमानतळ", "Explore Terminal 2": "टर्मिनल 2 पाहा", "Terminal 1": "टर्मिनल 1",
  "View main runway": "मुख्य धावपट्टी", "Runway crossing": "धावपट्टी क्रॉसिंग", Apron: "एप्रन", Approach: "उतरण्याचा मार्ग",
  Spotter: "स्पॉटर", Tower: "टॉवर", "Show me a plane →": "एखादे विमान दाखवा →",
  Aircraft: "विमान", Registration: "नोंदणी", "Recent flight legs": "अलीकडची उड्डाणे", Altitude: "उंची", Speed: "वेग",
  "Climb / descent": "चढण / उतरण", Heading: "दिशा", "From BOM": "BOM पासून अंतर", Squawk: "स्क्वॉक", "On the ground": "जमिनीवर",
  "from {c}": "{c} हून", "to {c}": "{c} कडे",
  Landed: "उतरले", Departed: "निघाले", Cancelled: "रद्द", Boarding: "बोर्डिंग", "Gate closed": "गेट बंद", Delayed: "उशीर",
  "Landing soon": "लवकरच उतरेल", "Due now": "आता अपेक्षित", "On time": "वेळेवर", "{d} late": "{d} उशीर",
  "Today at Mumbai": "आज मुंबईत", "since {t}": "{t} पासून", "Landed so far": "आतापर्यंत उतरली", "Taken off so far": "आतापर्यंत उडाली",
  "Busiest airline": "सर्वात व्यस्त विमान कंपनी", flights: "उड्डाणे", "Biggest plane": "सर्वात मोठे विमान", "Furthest flight": "सर्वात लांबचे उड्डाण",
  "Alert me when it lands": "उतरल्यावर मला कळवा",
  "We'll tell you when {f} lands. Keep this tab open.": "{f} उतरताच आम्ही तुम्हाला कळवू. हा टॅब उघडा ठेवा.",
  "Alert cancelled for {f}.": "{f} ची सूचना रद्द.",
  "{f} has landed at Mumbai.": "{f} मुंबईत उतरले आहे.",
  "{f} has reached its gate.": "{f} गेटवर पोहोचले आहे.",
  "Looking for planes…": "विमाने शोधत आहोत…",
  "Nobody within 10 km of landing right now. The sky is having a quiet moment.": "सध्या 10 किमीच्या आत उतरणारे कोणतेही विमान नाही. आकाश थोडा वेळ शांत आहे.",
  "No departures climbing out right now. We wave them off at 5,000 ft.": "सध्या कोणतेही विमान उड्डाण करून वर जात नाही. 5,000 फुटांवर आम्ही त्यांना निरोप देतो.",
  "No other aircraft are passing overhead right now.": "सध्या वरून दुसरे कोणतेही विमान जात नाही.",
  "Nothing on the ground is broadcasting right now.": "सध्या जमिनीवरील कोणतेही विमान सिग्नल पाठवत नाही.",
};
const DICTS = { en: {}, hi: HI, mr: MR };
export const LANGS = [["en", "English"], ["hi", "हिन्दी"], ["mr", "मराठी"]];
let lang = DICTS[localStorage.getItem("tinybom-lang")] ? localStorage.getItem("tinybom-lang") : "en";
export const getLang = () => lang;
export function t(key, vars) {
  let s = DICTS[lang][key] ?? key;
  if (vars) for (const k in vars) s = s.split(`{${k}}`).join(vars[k]);
  return s;
}
// Static text on the page: elements marked data-i18n keep their English as the key.
export function applyStatic() {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll("[data-i18n]")) {
    if (!el.dataset.i18nKey) el.dataset.i18nKey = el.textContent.trim();
    el.textContent = t(el.dataset.i18nKey);
  }
}
export function setLang(l) {
  lang = DICTS[l] ? l : "en";
  localStorage.setItem("tinybom-lang", lang);
  applyStatic();
}
