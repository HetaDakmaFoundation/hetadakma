/* ============================================================
   හෙට දැක්ම පදනම – App සැකසුම් / App configuration
   Setup උපදෙස් අනුව පහත අගයන් පුරවන්න. Fill these in by following the setup guide.
   ============================================================ */
self.APP_CONFIG = {
  // App version – App එක update කරන සෑම වාරයකම මෙම අංකය වැඩි කරන්න (උදා: 1.0.1 → 1.0.2).
  // Increase this every time you upload a new version, so phones pick up the update.
  version: '2.12.0',

  // මුදල් එකතු කිරීමේ ආකාරය / How member money is treated:
  //  'voluntary' – ලියාපදිංචියට සහ නිල බැංකු ගිණුමට පෙර: ස්වේච්ඡා දායකත්ව ("ලැබිය යුතු / ඉතිරි" නොපෙන්වයි)
  //  'official'  – නිල බැංකු ගිණුම විවෘත කළ පසු: ව්‍යවස්ථාවේ 7.2 අනුව නිල සාමාජික ගාස්තු
  feesMode: 'voluntary',

  // Apps Script Web app URL (Deploy → New deployment → Web app → URL)
  apiUrl: 'https://script.google.com/macros/s/AKfycbyS41TSoC40_VoRbWIJB70FJEkkqBrTCIrr9TCxmhcDAFo5vzkzRZwV2wITB1r0hQ/exec',

  // Phone notifications (විකල්ප / optional). Firebase console → Project settings → Your apps → Web app config
  firebase: null,
  /* උදාහරණය / example:
  firebase: {
    apiKey: '...', authDomain: '...', projectId: '...', storageBucket: '...',
    messagingSenderId: '...', appId: '...'
  },
  */
  // Firebase console → Project settings → Cloud Messaging → Web Push certificates → Key pair
  vapidKey: '',
};
