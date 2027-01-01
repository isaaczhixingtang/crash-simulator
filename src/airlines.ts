// Each row identifies a specific aircraft photograph on Wikimedia Commons.
// Stable IATA codes are persisted independently of the display order and title.
type Scheme = [
  id: string,
  country: string,
  name: string,
  title: string,
  base: string,
  primary: string,
  accent: string,
  mark: string,
  ink: string,
  style:
    "plain" | "sky" | "wrap" | "belly" | "ribbon" | "line" | "red" | "sweep",
  photo: string,
];

// prettier-ignore
const schemes: Scheme[] = [
  ["AH", "Algeria", "Air Algérie", "AIR ALGÉRIE", "#fafbfc", "#ffffff", "#e81d36", "bird", "#e81d36", "line", "Boeing_737-800_7T-VKG_Air_Algérie.jpg"],
  ["AR", "Argentina", "Aerolíneas Argentinas", "Aerolíneas Argentinas", "#66c6ed", "#0084cc", "#f6ce31", "bird", "#005b92", "sky", "Aerolineas_Argentinas,_LV-GIF,_Airbus_A330-202_(51272191963).jpg"],
  ["QF", "Australia", "Qantas", "QANTAS", "#fafbfc", "#e40021", "#ffffff", "roo", "#20202a", "wrap", "Qantas_(VH-ZNN)_Boeing_787-9_Dreamliner_on_final_at_Melbourne_Airport_(1).jpg"],
  ["VA", "Australia", "Virgin Australia", "virgin australia", "#fafbfc", "#e20c31", "#ffffff", "Virgin", "#e20c31", "plain", "Virgin_Australia_(VH-8IA)_Boeing_737_MAX_8_departing_Sydney_Airport_-_cropped.jpg"],
  ["OS", "Austria", "Austrian Airlines", "Austrian", "#fafbfc", "#e00024", "#ffffff", "arrow", "#e00024", "wrap", "OE-LZO(OS_A320-271N)(DEC2026).jpg"],
  ["J2", "Azerbaijan", "Azerbaijan Airlines", "AZERBAIJAN", "#174989", "#003767", "#44bbe6", "wave", "#ffffff", "sweep", "VP-BAK_Airbus_A320-251N_AZAL_Azerbaijan_Airlines_LGW_24_10.25_(54880715878).jpg"],
  ["GF", "Bahrain", "Gulf Air", "GULF AIR", "#fafbfc", "#b49655", "#ffffff", "bird", "#83692f", "wrap", "Gulf_Air_-_A9C-FD_-_Boeing_787-9_Dreamliner_-_MSN_39983_-_VGHS.jpg"],
  ["BG", "Bangladesh", "Biman Bangladesh Airlines", "Biman", "#fafbfc", "#e72036", "#ffffff", "bird", "#00784c", "ribbon", "20251011_Biman_S2-AJS_EGLL.jpg"],
  ["SN", "Belgium", "Brussels Airlines", "brussels airlines", "#fafbfc", "#ffffff", "#d50032", "dots", "#172f60", "plain", "Hamburg_Airport_Brussels_Airlines_Airbus_A319-111_OO-SSX_(DSC00119).jpg"],
  ["OB", "Bolivia", "Boliviana de Aviación", "BoA", "#fafbfc", "#113579", "#f9aa22", "wave", "#113579", "sweep", "CP-3208_A330-200,_Boliviana_de_Aviacion,_Miami_02-20-26_(55148082438).jpg"],
  ["AD", "Brazil", "Azul Brazilian Airlines", "Azul", "#fafbfc", "#092451", "#00aad3", "mosaic", "#092451", "plain", "A320neo_Azul_SBPA_(31500553833).jpg"],
  ["BI", "Brunei", "Royal Brunei Airlines", "Royal Brunei", "#fafbfc", "#fdd500", "#101010", "RB", "#151515", "wrap", "Boeing_787-8_'V8-DLC'_(21920761932).jpg"],
  ["FB", "Bulgaria", "Bulgaria Air", "BULGARIA AIR", "#fafbfc", "#ffffff", "#d82b34", "flag", "#353545", "plain", "Airbus_A320-214,_Bulgaria_Air_JP7388467.jpg"],
  ["AC", "Canada", "Air Canada", "AIR CANADA", "#fafbfc", "#10151a", "#e52032", "maple", "#13151c", "belly", "C-FNOG_-_Boeing_787-9_Dreamliner_-_Air_Canada_LHR_140423_(cropped).jpg"],
  ["TS", "Canada", "Air Transat", "AIR TRANSAT", "#fafbfc", "#1b427d", "#50ceeb", "star", "#184485", "wrap", "Airbus_A330-300_C-GCTS_-_Air_Transat_-_46740489194.jpg"],
  ["WS", "Canada", "WestJet", "WESTJET", "#fafbfc", "#123659", "#00b1a6", "maple", "#123659", "wrap", "WestJet_737_MAX_8_2.jpg"],
  ["CA", "China", "Air China", "AIR CHINA", "#fafbfc", "#ffffff", "#d92335", "phoenix", "#123e78", "line", "Air_China_Boeing_747-89L_on_finals_into_Beijing.jpg"],
  ["MU", "China", "China Eastern Airlines", "CHINA EASTERN", "#fafbfc", "#ffffff", "#e21937", "swallow", "#174885", "plain", "B-7882@PEK_(20240914131501).jpg"],
  ["CZ", "China", "China Southern Airlines", "CHINA SOUTHERN", "#fafbfc", "#138ac3", "#e52038", "flower", "#193876", "line", "B-309W@PEK_(20191029135846).jpg"],
  ["AV", "Colombia", "Avianca", "avianca", "#fafbfc", "#db002c", "#ff6138", "wave", "#db002c", "wrap", "N795AV(AVIANCA_B787-8)(DEC2026).jpg"],
  ["OU", "Croatia", "Croatia Airlines", "CROATIA", "#fafbfc", "#ffffff", "#e52a36", "squares", "#164784", "plain", "Croatia_Airlines_-_9A-CAP_-_Airbus_A220-300_-_London_Heathrow_Airport_(LHR)_(cropped).jpg"],
  ["MS", "Egypt", "Egyptair", "EGYPTAIR", "#fafbfc", "#ffffff", "#163775", "horus", "#163775", "sweep", "SU-GGJ(MS_A350-9)(DEC2026).jpg"],
  ["ET", "Ethiopia", "Ethiopian Airlines", "Ethiopian", "#fafbfc", "#079443", "#f9d626", "ethiopia", "#cf2231", "plain", "ET-AVD@PEK_(20190817163037).jpg"],
  ["FJ", "Fiji", "Fiji Airways", "FIJI AIRWAYS", "#fafbfc", "#30211e", "#ffffff", "sun", "#30211e", "plain", "Fiji_Airways_-_DQ-FAN_-_Sydney_Airport_-_24122024.jpg"],
  ["AY", "Finland", "Finnair", "FINNAIR", "#fafbfc", "#ffffff", "#111e48", "F", "#111e48", "plain", "OH-LWS(A359)AY1337.jpg"],
  ["AF", "France", "Air France", "AIRFRANCE", "#fafbfc", "#ffffff", "#e41f36", "france", "#092049", "plain", "Air_France_Airbus_A350-900_F-HUVM_on_final_approach_to_Boston_July_2026_1_(cropped).jpg"],
  ["TN", "French Polynesia", "Air Tahiti Nui", "AIR TAHITI NUI", "#29bdd6", "#005089", "#ffffff", "flower", "#005089", "sweep", "F-OVAA_(cropped).jpg"],
  ["LH", "Germany", "Lufthansa", "Lufthansa", "#fafbfc", "#071d49", "#ffffff", "crane", "#071d49", "wrap", "D-AIXO_Lufthansa_A359_MUC_\"Ulm\"_(49033191421).jpg"],
  ["A3", "Greece", "Aegean Airlines", "AEGEAN", "#fafbfc", "#0b2545", "#53c0ce", "gull", "#0b2545", "wrap", "SX-NEC_A320NEO_Aegean_LHR_4.11.20.jpg"],
  ["CX", "Hong Kong", "Cathay Pacific", "CATHAY PACIFIC", "#fafbfc", "#006866", "#ffffff", "brush", "#006866", "sky", "B-KPQ(CX-77W).jpg"],
  ["FI", "Iceland", "Icelandair", "Icelandair", "#fafbfc", "#102480", "#38c6e8", "wing", "#102480", "plain", "Berlin_Brandenburg_Airport_Icelandair_Boeing_737-8_MAX_TF-ICY_(DSC07832).jpg"],
  ["AI", "India", "Air India", "AIR INDIA", "#fafbfc", "#d21e38", "#f5ad36", "vista", "#c21834", "plain", "VT-JRF_@_JFK,_2024-11-04_(cropped).png"],
  ["6E", "India", "IndiGo", "INDIGO", "#fafbfc", "#202c89", "#77c3ef", "wing", "#202c89", "belly", "IndiGo_Airbus_A320neo_F-WWDG_(to_VT-ITI)_(28915135713).jpg"],
  ["GA", "Indonesia", "Garuda Indonesia", "Garuda Indonesia", "#fafbfc", "#123e84", "#26c4be", "wave", "#174884", "sweep", "Boeing_777-300ER_Garuda_Indonesia_PK-GIK.png"],
  ["EI", "Ireland", "Aer Lingus", "Aer Lingus", "#fafbfc", "#007b78", "#72ca56", "clover", "#007b78", "wrap", "Berlin_Brandenburg_Airport_Aer_Lingus_Airbus_A320-251N_EI-NSA_(DSC05752).jpg"],
  ["FR", "Ireland", "Ryanair", "RYANAIR", "#fafbfc", "#122350", "#ffc42e", "harp", "#122350", "belly", "Ryanair,_EI-DYZ,_Boeing_737-8AS_(49585974527).jpg"],
  ["LY", "Israel", "El Al", "EL AL", "#fafbfc", "#ffffff", "#164890", "david", "#164890", "line", "4X-EDO(ELAL)B787-9(DEC2026).jpg"],
  ["AZ", "Italy", "ITA Airways", "ITA AIRWAYS", "#1386cc", "#0b9558", "#ce2436", "italy", "#ffffff", "plain", "EI-IFB_(cropped).jpg"],
  ["NH", "Japan", "All Nippon Airways", "ANA", "#fafbfc", "#103ea0", "#1cb6e9", "ANA", "#103ea0", "ribbon", "JA885A@PEK_(20220221162726).jpg"],
  ["JL", "Japan", "Japan Airlines", "JAPAN AIRLINES", "#fafbfc", "#ffffff", "#d91633", "jal", "#15151a", "plain", "JA09WJ_(55090440322).jpg"],
  ["RJ", "Jordan", "Royal Jordanian", "Royal Jordanian", "#53565a", "#28262d", "#ddb448", "crown", "#ffffff", "belly", "Royal_Jordanian_JY-RAC_Airbus_A320-271N_Stockholm-Arlanda_Airport_(cropped).jpg"],
  ["KC", "Kazakhstan", "Air Astana", "AIR ASTANA", "#fafbfc", "#103467", "#d7ad60", "sun", "#103467", "belly", "Air_Astana,_P4-KDE,_Airbus_A321-271N_(46715427705).jpg"],
  ["KQ", "Kenya", "Kenya Airways", "KENYA AIRWAYS", "#fafbfc", "#e01931", "#ffffff", "KQ", "#e01931", "wrap", "5Y-KZC_Boeing_787_Kenya_Airways_(34754105944).jpg"],
  ["KU", "Kuwait", "Kuwait Airways", "KUWAIT AIRWAYS", "#fafbfc", "#123667", "#59beed", "gull", "#123667", "wrap", "9K-AOJ_-_Boeing_777-369(ER)_-_Kuwait_Airways_-_Al-Mesila_-_MSN_62567_-_VGHS.jpg"],
  ["BT", "Latvia", "airBaltic", "airBaltic", "#fafbfc", "#c5e600", "#14294e", "Baltic", "#14294e", "wrap", "Berlin_Brandenburg_Airport_airBaltic_Airbus_A220-300_YL-ABE_(DSC0866).jpg"],
  ["ME", "Lebanon", "Middle East Airlines", "MEA", "#fafbfc", "#ffffff", "#00825f", "cedar", "#123769", "line", "Frankfurt_Airport_Middle_East_Airlines_Airbus_A321-271NX_T7-ME5_(DSC09950).jpg"],
  ["LG", "Luxembourg", "Luxair", "Luxair", "#fafbfc", "#66cdf1", "#e62e43", "wing", "#114a82", "sky", "LX-LBR_B737-700,_Luxair,_Palma_de_Mallorca_09-06-26.jpg"],
  ["AK", "Malaysia", "AirAsia", "AIRASIA", "#e61730", "#e61730", "#ffffff", "AirAsia", "#ffffff", "plain", "9M-VAH_A321neo_2026-02-16_KUL_AirAsia_9N1A2892ps1.jpg"],
  ["MH", "Malaysia", "Malaysia Airlines", "malaysia", "#fafbfc", "#ffffff", "#d52043", "kite", "#133d76", "sweep", "9M-MAG_Airbus_A350-900_Malaysia_Airlines_LHR_13.10.22_(52429679460)_(cropped).jpg"],
  ["MK", "Mauritius", "Air Mauritius", "AIR MAURITIUS", "#fafbfc", "#df1134", "#ffffff", "bird", "#df1134", "plain", "3B-NCF_@_CDG,_2024-08-13.jpg"],
  ["AM", "Mexico", "Aeroméxico", "AEROMÉXICO", "#fafbfc", "#102344", "#e61e38", "eagle", "#102344", "belly", "XA-OOO_B737-800,_Aeromexico,_Miami_02-20-26.jpg"],
  ["OM", "Mongolia", "MIAT Mongolian Airlines", "MIAT", "#fafbfc", "#104781", "#f3c124", "horse", "#104781", "line", "MIAT_Mongolian_Airlines_Boeing_767-300ER_JU-1021_SVO_Jan_2014.png"],
  ["AT", "Morocco", "Royal Air Maroc", "ROYAL AIR MAROC", "#fafbfc", "#e01f32", "#007748", "star", "#e01f32", "line", "CN-RGZ@PEK_(20200414153838).jpg"],
  ["RA", "Nepal", "Nepal Airlines", "NEPAL AIRLINES", "#fafbfc", "#d81435", "#143b88", "wave", "#143b88", "sweep", "9N-ALY@PEK_(20210517062752).jpg"],
  ["KL", "Netherlands", "KLM", "KLM", "#00a5df", "#00a5df", "#ffffff", "klm", "#ffffff", "sky", "Airbus_A350-941XWB_KLM_Royal_Dutch_Airlines_-_PH-ZNA.jpg"],
  ["NZ", "New Zealand", "Air New Zealand", "AIR NEW ZEALAND", "#fafbfc", "#111111", "#ffffff", "koru", "#111111", "wrap", "Air_New_Zealand,_Boeing_787-9,_ZK-NZF_NRT_(18139364859).jpg"],
  ["WY", "Oman", "Oman Air", "OMAN AIR", "#fafbfc", "#007e96", "#d8b465", "wave", "#006884", "ribbon", "Boeing_787-9_‘A4O-SC’_Oman_Air_(cropped).jpg"],
  ["PK", "Pakistan", "Pakistan International Airlines", "PIA", "#fafbfc", "#00533b", "#ffffff", "moon", "#00533b", "belly", "AP-BGY_KJFK_(37725309116).jpg"],
  ["CM", "Panama", "Copa Airlines", "Copa Airlines", "#fafbfc", "#12366a", "#d0a657", "globe", "#12366a", "belly", "Copa_Boeing_737-8_MAX_HP-9814CMP_BWI_MD1.jpg"],
  ["PR", "Philippines", "Philippine Airlines", "Philippines", "#fafbfc", "#173b85", "#ffc525", "rays", "#173b85", "plain", "EGLL_-_Boeing_777_-_Philippine_Airlines_-_RP-C7775_(49479466173).jpg"],
  ["LO", "Poland", "LOT Polish Airlines", "LOT", "#fafbfc", "#142957", "#ffffff", "crane", "#142957", "plain", "LOT_Boeing_787-8_(SP-LRA)_arrives_London_Heathrow_11Apr2015_arp.jpg"],
  ["TP", "Portugal", "TAP Air Portugal", "TAP AIR PORTUGAL", "#fafbfc", "#80b622", "#e52538", "tap", "#81b623", "wrap", "Berlin_Brandenburg_Airport_TAP_Air_Portugal_Airbus_A321-251NX_CS-TXD_(DSC06323).jpg"],
  ["QR", "Qatar", "Qatar Airways", "QATAR", "#dadde0", "#dadde0", "#681339", "oryx", "#681339", "sky", "Qatar_Airways_Airbus_A350-1000_(A7-ANA).jpg"],
  ["RO", "Romania", "TAROM", "TAROM", "#fafbfc", "#163979", "#ffffff", "bird", "#163979", "plain", "YR-BGK_Boeing_737-82R_Tarom_LHR_17.1.22.jpg"],
  ["WB", "Rwanda", "RwandAir", "RwandAir", "#fafbfc", "#134591", "#f8ce23", "sun", "#134591", "sweep", "RwandAir,_9XR-WP,_Airbus_A330-343_(49585240193)_(cropped).jpg"],
  ["SV", "Saudi Arabia", "Saudia", "SAUDIA", "#fafbfc", "#103974", "#c4a268", "palm", "#103974", "belly", "HZ-AR29_Boeing_787-10_Saudia_Arabian_Airlines_LHR_3.1.25.jpg"],
  ["JU", "Serbia", "Air Serbia", "AIR SERBIA", "#fafbfc", "#163967", "#e02335", "eagle", "#163967", "plain", "Air_Serbia_A319.jpg"],
  ["HM", "Seychelles", "Air Seychelles", "AIR SEYCHELLES", "#fafbfc", "#149993", "#e93937", "bird", "#149993", "sweep", "A6-EYZ_-_Air_Seychelles_-_Airbus_A330-243_-_HKG_(13448695105).jpg"],
  ["SQ", "Singapore", "Singapore Airlines", "SINGAPORE AIRLINES", "#fafbfc", "#092451", "#f5b831", "singapore", "#092451", "ribbon", "9V-SHL@PEK_(20200403135704).jpg"],
  ["SA", "South Africa", "South African Airways", "SOUTH AFRICAN", "#fafbfc", "#123d92", "#008258", "africa", "#163479", "plain", "South_African_Airways_A340-300_ZS-SXE_(cropped).jpg"],
  ["KE", "South Korea", "Korean Air", "KOREAN AIR", "#8ad4f4", "#8ad4f4", "#e82037", "yin", "#113c85", "sky", "Korean_Air_Boeing_777-300ER_HL8008_departing_Boston,_April_2025.jpg"],
  ["IB", "Spain", "Iberia", "IBERIA", "#fafbfc", "#e51f25", "#fdb526", "wave", "#dd1c28", "wrap", "Iberia_Airbus_A350-941XWB_EC-NDR_departing_JFK_Airport.jpg"],
  ["UL", "Sri Lanka", "SriLankan Airlines", "SriLankan", "#fafbfc", "#ffffff", "#009976", "peacock", "#164682", "plain", "SriLankan_Airlines_4R-ALO_Airbus_A330-343_Melbourne_International_Airport_(MEL_YMML)_(52253486478)_(cropped).jpg"],
  ["SK", "Sweden", "Scandinavian Airlines", "SAS", "#fafbfc", "#103cab", "#ffffff", "SAS", "#777d89", "wrap", "SE-RSE@PEK_(20220221140316).jpg"],
  ["LX", "Switzerland", "Swiss International Air Lines", "SWISS", "#fafbfc", "#dc062e", "#ffffff", "cross", "#dc062e", "plain", "HB-JNB_Boeing_777-300_Swissair_LHR_4.11.20.jpg"],
  ["CI", "Taiwan", "China Airlines", "CHINA AIRLINES", "#fafbfc", "#ffffff", "#f08eb2", "flower", "#34386d", "sky", "B-18902@HKG_(20190328181730).jpg"],
  ["BR", "Taiwan", "EVA Air", "EVA AIR", "#fafbfc", "#00765e", "#ff8723", "globe", "#00765e", "belly", "20240107_Boeing_787-10_of_EVA_Air_(B-17813)_at_SHA_01.jpg"],
  ["TG", "Thailand", "Thai Airways International", "THAI", "#fafbfc", "#512580", "#f4b434", "flower", "#512580", "ribbon", "HS-TKZ@PEK_(20191029154241).jpg"],
  ["TU", "Tunisia", "Tunisair", "TUNISAIR", "#fafbfc", "#ffffff", "#d71132", "gull", "#d71132", "plain", "Airbus_A320_-_TS-IMH_from_Tunisair_landing_at_ORYU_airport.jpg"],
  ["TK", "Turkey", "Turkish Airlines", "TURKISH AIRLINES", "#fafbfc", "#e31729", "#ffffff", "stork", "#19305c", "plain", "Berlin_Brandenburg_Airport_Turkish_Airlines_Airbus_A350-941_TC-LGJ_(DSC01105).jpg"],
  ["PS", "Ukraine", "Ukraine International Airlines", "UKRAINE INTERNATIONAL", "#fafbfc", "#125bb2", "#fcdc25", "wing", "#125bb2", "plain", "Ukraine_International_Airlines,_UR-UID,_Boeing_737-8KV_(49585806536).jpg"],
  ["EK", "United Arab Emirates", "Emirates", "Emirates", "#fafbfc", "#008048", "#e52b34", "emirates", "#b38a38", "plain", "Hamburg_Airport_Emirates_Boeing_777-31HER_A6-ENV_(DSC05111).jpg"],
  ["EY", "United Arab Emirates", "Etihad Airways", "ETIHAD", "#f2ead6", "#bd9151", "#773c33", "facets", "#987029", "plain", "Etihad_Boeing_787-9_A6-BNI_IAD_VA2.jpg"],
  ["BA", "United Kingdom", "British Airways", "BRITISH AIRWAYS", "#fafbfc", "#122d61", "#d92243", "union", "#122d61", "belly", "G-XWBF(A350-1041)EVENING-ESSO-27L-TAKEOFF.jpg"],
  ["VS", "United Kingdom", "Virgin Atlantic", "virgin atlantic", "#eeeef0", "#c61432", "#ffffff", "Virgin", "#c61432", "wrap", "Airbus_A350-1041_‘G-VJAM’_Virgin_Atlantic.jpg"],
  ["AA", "United States", "American Airlines", "American", "#cbd1d7", "#24529a", "#e82236", "usa", "#364c65", "plain", "American_Airlines_Boeing_777-300ER_(2-1_crop).jpg"],
  ["DL", "United States", "Delta Air Lines", "DELTA", "#fafbfc", "#0a2052", "#e3193d", "delta", "#0a2052", "belly", "N510DN@PEK_(20190609140430).jpg"],
  ["WN", "United States", "Southwest Airlines", "Southwest", "#294ba4", "#294ba4", "#ffc92d", "southwest", "#ffffff", "red", "Southwest_Boeing_737-8_MAX_N8971L_BWI_MD1.jpg"],
  ["UA", "United States", "United Airlines", "UNITED", "#fafbfc", "#144191", "#58a7ef", "globe", "#144191", "belly", "N2749U@PEK_(20211130144100).jpg"],
  ["VN", "Vietnam", "Vietnam Airlines", "Vietnam Airlines", "#00849b", "#006881", "#f4c458", "lotus", "#f4c458", "belly", "VN-A871@PEK_(20180324142614).jpg"],
];

export const airlines = schemes.map(
  ([
    id,
    country,
    name,
    title,
    base,
    primary,
    accent,
    mark,
    ink,
    style,
    photo,
  ]) => ({
    id,
    country,
    name,
    title,
    base,
    primary,
    accent,
    mark,
    ink,
    style,
    photo,
  }),
);
export type Airline = (typeof airlines)[number];
export const byId = new Map(airlines.map((a) => [a.id, a]));
export const reference = (a: Airline) =>
  `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(a.photo)}`;

function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]/g, "");
}

export function searchAirlines(query: string) {
  const key = normalize(query);
  return airlines.filter((a) =>
    [a.country, a.name, a.title, a.id].some((s) => normalize(s).includes(key)),
  );
}
