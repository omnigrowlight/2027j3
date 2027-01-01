import type { WpFontPairingKey, WpRadiusVibe } from '../types/wpVibe';

export interface OccasionPreset {
  id: string;
  label: string;
  category: 'wedding' | 'funeral' | 'bridal' | 'birthday' | 'baby_shower' | 'graduation' | 'church_gala';
  tagline: string;
  badgeText: string;
  accentHex: string;
  accentTextHex: string;
  surfaceHex: string;
  textHex: string;
  heroOverlayHex: string;
  fontPairing: WpFontPairingKey;
  radius: WpRadiusVibe;
  heroKicker: string;
  heroHeading: string;
  heroSubheading: string;
  heroPromoNote: string;
  ctaLabel: string;
  secondaryCtaLabel: string;
  glanceTitle: string;
  glanceItems: Array<{ id: string; title: string; meta: string; price: string }>;
  trustItems: Array<{ title: string; detail: string }>;
  aboutHeading: string;
  aboutBody: string;
  enquiryHeading: string;
  enquirySubheading: string;
  footerTagline: string;
  recommendedCanvaQuery: string;
  defaultHeroFallbackImage?: string;
}

export const OCCASION_PRESETS: OccasionPreset[] = [
  {
    id: 'bridal_glam',
    label: 'Bridal Glam Package',
    category: 'bridal',
    tagline: 'Editorial dark emerald & gold package checkout',
    badgeText: 'Bridal package',
    accentHex: '#C9A25B',
    accentTextHex: '#0D2621',
    surfaceHex: '#0F2B25',
    textHex: '#0F172A',
    heroOverlayHex: '#0B231E',
    fontPairing: 'playfair_inter',
    radius: 'balanced',
    heroKicker: 'Bridal package · Custom wedding date · In-studio or venue call-out',
    heroHeading: 'Bridal hair & glam package',
    heroSubheading:
      'Includes bridal trial, wedding-day styling, touch-up kit, and optional bridesmaid add-ons.',
    heroPromoNote: 'Save 10% with code BRIDE10',
    ctaLabel: 'Build your package',
    secondaryCtaLabel: 'View packages',
    glanceTitle: 'Package options',
    glanceItems: [
      { id: 'bg-1', title: 'Bride Only Glam', meta: 'Trial + wedding day + touch-up kit', price: 'R3,800' },
      { id: 'bg-2', title: 'Bridesmaid Add-on', meta: 'Per bridesmaid · Hair & soft glam', price: 'R950' },
      { id: 'bg-3', title: 'Mother of the Bride', meta: 'Soft glam + classic styling', price: 'R850' },
      { id: 'bg-4', title: 'Venue Call-Out Fee', meta: 'Within 40km · Early morning setup', price: 'R650' },
    ],
    trustItems: [
      { title: 'Flexible date lock', detail: 'Hold your wedding date with a 30% deposit.' },
      { title: 'On-site or in-studio', detail: 'Travel team available across your area.' },
      { title: 'Instant WhatsApp confirmation', detail: 'Direct timeline coordination with your stylist.' },
    ],
    aboutHeading: 'Timeless calm on your wedding morning',
    aboutBody:
      'We build a relaxed getting-ready schedule around your photographer and ceremony time, using long-wear products suited to every skin tone and hair texture.',
    enquiryHeading: 'Lock in your wedding date & checkout',
    enquirySubheading:
      'Choose your package, enter your wedding date and headcount, and pay your booking deposit directly online.',
    footerTagline: 'Bridal styling, trial sessions & wedding-day glam',
    recommendedCanvaQuery: 'bridal hair package flyer dark green gold',
  },
  {
    id: 'funeral_obituary',
    label: 'Funeral & Obituary',
    category: 'funeral',
    tagline: 'Dignified tribute, service programme & contributions',
    badgeText: 'In loving memory',
    accentHex: '#C4A46A',
    accentTextHex: '#18181B',
    surfaceHex: '#18181B',
    textHex: '#18181B',
    heroOverlayHex: '#111114',
    fontPairing: 'playfair_inter',
    radius: 'sharp',
    heroKicker: 'Celebration of life · 1948 – 2027 · Memorial & burial service',
    heroHeading: 'In loving memory of a life well lived',
    heroSubheading:
      'View the funeral service programme, venue directions, share a condolence message, or send a family contribution & floral wreath.',
    heroPromoNote: 'Livestream link shared via WhatsApp on the morning of service',
    ctaLabel: 'Send tribute / contribute',
    secondaryCtaLabel: 'Service schedule',
    glanceTitle: 'Order of service',
    glanceItems: [
      { id: 'fn-1', title: 'Viewing & Family Tribute', meta: 'Saturday · 08:00 AM · Main Chapel', price: 'Chapel A' },
      { id: 'fn-2', title: 'Funeral Service', meta: 'Saturday · 09:30 AM · Hymns & Eulogy', price: 'Live Stream' },
      { id: 'fn-3', title: 'Graveside Burial', meta: 'Saturday · 11:45 AM · Memorial Park', price: 'Section 4' },
      { id: 'fn-4', title: 'Repast / Fellowship Meal', meta: 'Saturday · 13:00 PM · Community Hall', price: 'All Welcome' },
    ],
    trustItems: [
      { title: 'Shareable obituary link', detail: 'Send one calm page on WhatsApp instead of heavy PDFs.' },
      { title: 'Family contributions', detail: 'Secure EFT, card, or Mobile Money support options.' },
      { title: 'Floral wreaths & tributes', detail: 'Leave condolences or order tribute flowers online.' },
    ],
    aboutHeading: 'Life story & cherished memories',
    aboutBody:
      'A devoted parent, mentor, and pillar of the community whose kindness touched every family gathered here today. We invite loved ones near and far to light a candle, share a memory, and join us in celebration of a remarkable life.',
    enquiryHeading: 'Leave a tribute or send a family contribution',
    enquirySubheading:
      'Send a condolence note to the family, RSVP for attendance, or request wreath / contribution payment details.',
    footerTagline: 'In loving memory · Service details, directions & family tributes',
    recommendedCanvaQuery: 'funeral obituary program flyer black gold',
  },
  {
    id: 'wedding_rsvp',
    label: 'Wedding & RSVP',
    category: 'wedding',
    tagline: 'Save-the-date, schedule, registry & cash gifts',
    badgeText: 'You are invited',
    accentHex: '#B8935A',
    accentTextHex: '#1F1612',
    surfaceHex: '#2C221B',
    textHex: '#1F1612',
    heroOverlayHex: '#1D1611',
    fontPairing: 'playfair_inter',
    radius: 'sharp',
    heroKicker: 'Save the date · Saturday, 14 November · Reception follows ceremony',
    heroHeading: 'Celebrate our wedding day with us',
    heroSubheading:
      'Everything our guests need in one place: ceremony schedule, dress code, accommodation tips, RSVP confirmation, and gift registry.',
    heroPromoNote: 'Kindly RSVP by 10 October · Formal Garden Attire',
    ctaLabel: 'Confirm RSVP / Gift',
    secondaryCtaLabel: 'View weekend details',
    glanceTitle: 'Wedding weekend schedule',
    glanceItems: [
      { id: 'wd-1', title: 'Guest Arrival & Welcome Drink', meta: '14:30 · Courtyard Terrace', price: 'Drinks' },
      { id: 'wd-2', title: 'Wedding Ceremony', meta: '15:00 · Glass Conservatory', price: 'Seated' },
      { id: 'wd-3', title: 'Sunset Cocktails & Photos', meta: '16:15 · Olive Grove Lawn', price: 'Canapés' },
      { id: 'wd-4', title: 'Dinner Reception & Dancing', meta: '18:00 · Grand Hall', price: '3-Course' },
    ],
    trustItems: [
      { title: 'Instant RSVP tracking', detail: 'Capture meal preferences, allergies & plus-ones.' },
      { title: 'Gift registry & cash fund', detail: 'Direct honeymoon or home contribution checkout.' },
      { title: 'Maps & WhatsApp updates', detail: 'Share live venue updates directly with guests.' },
    ],
    aboutHeading: 'Our story & wedding notes',
    aboutBody:
      'We are so grateful to celebrate this chapter surrounded by family and lifelong friends. Parking is available on-site, and ride-share drop-off is located at the main gate.',
    enquiryHeading: 'RSVP & honeymoon gift contribution',
    enquirySubheading:
      'Confirm your attendance, note any dietary requests, or leave a blessing with an optional gift contribution.',
    footerTagline: 'Ceremony details, RSVP & wedding registry',
    recommendedCanvaQuery: 'luxury wedding invitation flyer beige gold',
  },
  {
    id: 'birthday_milestone',
    label: 'Birthday / Milestone Party',
    category: 'birthday',
    tagline: 'Flyer banner, table RSVP & gift/bottle checkout',
    badgeText: 'VIP celebration',
    accentHex: '#E0B55E',
    accentTextHex: '#1F1028',
    surfaceHex: '#23112E',
    textHex: '#181020',
    heroOverlayHex: '#1A0C22',
    fontPairing: 'fraunces_dm',
    radius: 'soft',
    heroKicker: 'Milestone celebration · Doors open 19:00 · Live DJ & dinner',
    heroHeading: 'An unforgettable night of celebration',
    heroSubheading:
      'Upload your Canva party flyer, share venue details, sell VIP tables or tickets, and collect birthday gift contributions seamlessly.',
    heroPromoNote: 'Early bird tables close Friday · Dress to impress',
    ctaLabel: 'RSVP / Book table',
    secondaryCtaLabel: 'Event highlights',
    glanceTitle: 'Entry & gift options',
    glanceItems: [
      { id: 'bd-1', title: 'General RSVP Pass', meta: 'Includes welcome drink & dinner', price: 'Free / RSVP' },
      { id: 'bd-2', title: 'VIP Booth (6 Guests)', meta: 'Reserved seating + bottle service', price: 'R3,500' },
      { id: 'bd-3', title: 'Birthday Gift Fund', meta: 'Send any amount online', price: 'Any amount' },
      { id: 'bd-4', title: 'After-party Shuttle', meta: 'Safe return transport option', price: 'R250' },
    ],
    trustItems: [
      { title: 'One-link invite', detail: 'Share straight to WhatsApp groups & Instagram bio.' },
      { title: 'Table & ticket checkout', detail: 'Track paid VIP bookings automatically.' },
      { title: 'Use your Canva flyer', detail: 'Import your own artwork directly into the hero.' },
    ],
    aboutHeading: 'Dinner, music & great company',
    aboutBody:
      'Bring your best energy as we toast to another incredible year. Secure your spot below so our venue team can prepare your seat and welcome drink.',
    enquiryHeading: 'Reserve your spot or send a birthday gift',
    enquirySubheading:
      'Let us know if you are attending solo or booking a table, and complete any table payment online.',
    footerTagline: 'Party details, RSVP & table reservations',
    recommendedCanvaQuery: 'birthday dinner party flyer purple gold',
  },
  {
    id: 'baby_shower',
    label: 'Baby Shower / Naming',
    category: 'baby_shower',
    tagline: 'Soft botanical invite, wishes & gift registry',
    badgeText: 'Baby celebration',
    accentHex: '#0F5C4D',
    accentTextHex: '#FFFFFF',
    surfaceHex: '#253D37',
    textHex: '#0F172A',
    heroOverlayHex: '#182C27',
    fontPairing: 'fraunces_dm',
    radius: 'soft',
    heroKicker: 'Shower & naming ceremony · Brunch served · Games & gifts',
    heroHeading: 'Celebrating our little blessing',
    heroSubheading:
      'Join family and close friends for a warm afternoon of brunch, blessings, and celebrating the upcoming arrival.',
    heroPromoNote: 'Neutral sage & ivory theme · Diaper raffle on arrival',
    ctaLabel: 'RSVP / Send a gift',
    secondaryCtaLabel: 'Registry details',
    glanceTitle: 'Celebration details',
    glanceItems: [
      { id: 'bs-1', title: 'Welcome Brunch & Tea', meta: '11:00 · Garden Pavilion', price: 'RSVP' },
      { id: 'bs-2', title: 'Baby Blessing & Games', meta: '12:30 · Main Lounge', price: 'Included' },
      { id: 'bs-3', title: 'Nursery Gift Contribution', meta: 'Optional online gift voucher', price: 'R300+' },
      { id: 'bs-4', title: 'Diaper & Wipe Bundle', meta: 'Newborn or Size 1 appreciated', price: 'Registry' },
    ],
    trustItems: [
      { title: 'Easy guest list', detail: 'Collect guest count and notes in seconds.' },
      { title: 'Gift fund checkout', detail: 'No duplicate gifts — direct contribution option.' },
      { title: 'Canva flyer ready', detail: 'Drop in your baby shower design in one click.' },
    ],
    aboutHeading: 'With love and gratitude',
    aboutBody:
      'Your presence and prayers mean the world to our growing family. Please RSVP below so we can save your seat and brunch plate.',
    enquiryHeading: 'Confirm attendance or contribute a gift',
    enquirySubheading:
      'Leave a sweet wish for baby and parents, confirm attendance, or reserve a gift voucher.',
    footerTagline: 'Baby shower RSVP, venue directions & gift registry',
    recommendedCanvaQuery: 'baby shower invitation flyer sage botanical',
  },
  {
    id: 'graduation_dinner',
    label: 'Graduation / Achievement',
    category: 'graduation',
    tagline: 'Midnight navy & gold dinner RSVP & gift fund',
    badgeText: 'Class of 2027',
    accentHex: '#D4A853',
    accentTextHex: '#0F172A',
    surfaceHex: '#101E38',
    textHex: '#0F172A',
    heroOverlayHex: '#0B162B',
    fontPairing: 'playfair_inter',
    radius: 'balanced',
    heroKicker: 'Graduation dinner · Ceremony & family celebration',
    heroHeading: 'Honouring a milestone achievement',
    heroSubheading:
      'Share the ceremony times, graduation dinner venue, photo gallery, and an easy option for family to RSVP or contribute toward the celebration.',
    heroPromoNote: 'Formal black & gold · Please confirm seats early',
    ctaLabel: 'RSVP / Congratulate',
    secondaryCtaLabel: 'Programme times',
    glanceTitle: 'Celebration programme',
    glanceItems: [
      { id: 'gr-1', title: 'Academic Ceremony', meta: '10:00 · Main Auditorium', price: 'Grad Hall' },
      { id: 'gr-2', title: 'Campus Family Photos', meta: '12:30 · Lawn & Steps', price: 'Open' },
      { id: 'gr-3', title: 'Celebration Dinner', meta: '18:00 · Private Dining Room', price: 'RSVP' },
      { id: 'gr-4', title: 'Gift / Career Launch Fund', meta: 'Optional contribution online', price: 'Any amount' },
    ],
    trustItems: [
      { title: 'Instant WhatsApp sharing', detail: 'Easy for elders and out-of-town guests.' },
      { title: 'Exact seating headcount', detail: 'Avoid surprises with dinner reservations.' },
      { title: 'Direct gift checkout', detail: 'Safe online payments with instant receipt.' },
    ],
    aboutHeading: 'Thank you for walking this journey with me',
    aboutBody:
      'Every late night, encouragement call, and sacrifice led to this moment. I would be honoured to celebrate this milestone with you.',
    enquiryHeading: 'RSVP for dinner or send a congratulatory note',
    enquirySubheading:
      'Confirm your seats below and optionally contribute toward the graduate gift fund.',
    footerTagline: 'Graduation ceremony details, dinner RSVP & wishes',
    recommendedCanvaQuery: 'graduation party flyer navy blue gold',
  },
  {
    id: 'church_gala',
    label: 'Church / Conference / Gala',
    category: 'church_gala',
    tagline: 'Flyer banner, registration tiers & offerings/tickets',
    badgeText: 'Special gathering',
    accentHex: '#C9A25B',
    accentTextHex: '#0F2B25',
    surfaceHex: '#0F2B25',
    textHex: '#0F172A',
    heroOverlayHex: '#0B211C',
    fontPairing: 'playfair_inter',
    radius: 'balanced',
    heroKicker: 'Annual gathering · Keynote speakers · Registration open',
    heroHeading: 'Register for this year’s special gathering',
    heroSubheading:
      'Replace static WhatsApp flyers with a live registration page featuring your Canva poster, speaker schedule, ticket tiers, and secure giving.',
    heroPromoNote: 'Group registration discount available · Code GROUP10',
    ctaLabel: 'Register / Give now',
    secondaryCtaLabel: 'View programme',
    glanceTitle: 'Registration & sessions',
    glanceItems: [
      { id: 'cg-1', title: 'General Admission', meta: 'Full-day access + programme booklet', price: 'Free / R150' },
      { id: 'cg-2', title: 'VIP Delegate / Gala Seat', meta: 'Front seating + formal dinner', price: 'R750' },
      { id: 'cg-3', title: 'Table of 8 (Sponsor)', meta: 'Branded table + acknowledgements', price: 'R5,500' },
      { id: 'cg-4', title: 'Love Offering / Donation', meta: 'Support the mission directly', price: 'Any amount' },
    ],
    trustItems: [
      { title: 'Instant QR confirmations', detail: 'Track delegates and RSVPs in one dashboard.' },
      { title: 'Fast online giving', detail: 'EFT, card, and Mobile Money ready.' },
      { title: 'Synced with Canva flyers', detail: 'Update your event artwork anytime.' },
    ],
    aboutHeading: 'Purpose, fellowship & lasting impact',
    aboutBody:
      'Expect inspiring sessions, meaningful networking, and warm hospitality. Reserve your pass below to receive your venue directions and arrival reminder on WhatsApp.',
    enquiryHeading: 'Register, reserve a table, or contribute',
    enquirySubheading:
      'Complete your attendee details below to lock in your seat or submit a sponsorship/offering.',
    footerTagline: 'Event registration, schedule & online contributions',
    recommendedCanvaQuery: 'church conference gala flyer emerald gold',
  },
];
