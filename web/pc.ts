/** The app as the computer sees it: the phone app and the desktop layer over it. The order of the imports is the order the modules start in. */
import * as m0 from "./i18n";
import * as m1 from "./core/util";
import * as m2 from "./core/model";
import * as m3 from "./core/period";
import * as mac from "./core/accountcalc.ts";
import * as m4 from "./core/categories";
import * as ml1 from "./core/loancalc";
import * as ml2 from "./core/loans";
import * as m5 from "./ui/dom";
import * as m5s from "./ui/sortable";
import * as m5w from "./ui/swipedown";
import * as m6 from "./ui/widgets";
import * as msc from "./ui/scale";
import * as m7 from "./ui/notes";
import * as m8 from "./ui/calc";
import * as m9 from "./ui/details";
import * as m10 from "./ui/theme";
import * as m11 from "./core/currency";
import * as m11m from "./core/merge";
import * as m12 from "./data/storage";
import * as m12s from "./data/sync";
import * as m12c from "./ui/conflicts";
import * as mck from "./data/check";
import * as m13 from "./data/moneymanager";
import * as m14 from "./data/rates";
import * as m15 from "./data/assistant";
import * as m16 from "./data/cloud";
import * as mro from "./screens/old-rates";
import * as mdm from "./screens/damaged";
import * as m17 from "./screens/home";
import * as m18 from "./screens/records-calendar";
import * as m19 from "./screens/records-months";
import * as m20 from "./screens/records";
import * as m21 from "./screens/entry";
import * as m22 from "./screens/accounts";
import * as m23 from "./screens/capital";
import * as m24 from "./screens/accounts-edit";
import * as m25 from "./screens/stats-extra";
import * as m26 from "./screens/stats-history";
import * as m27 from "./screens/stats-draw";
import * as m28 from "./screens/stats-catalog";
import * as m29 from "./screens/stats";
import * as m30 from "./screens/stats-info";
import * as m31 from "./screens/stats-loan";
import * as m32 from "./screens/builder-data";
import * as m33 from "./screens/builder";
import * as m34 from "./screens/budget";
import * as m35 from "./screens/categories";
import * as m36 from "./screens/settings";
import * as m37 from "./screens/about";
import * as m38 from "./screens/settings-pages";
import * as m39 from "./screens/chat";
import * as m40 from "./screens/reset";
import * as m41 from "./ui/lock";
import * as m42 from "./ui/pclink";
import * as m43 from "./ui/nav";
import * as m43d from "./ui/drawer";
import * as mg1 from "./core/goalcalc";
import * as mg2 from "./core/goals";
import * as mg3 from "./screens/goals";
import * as ml3 from "./screens/loans";
import * as ml4 from "./screens/loan-pay";
import * as map from "./screens/account-plans";
import * as mav from "./screens/account-view";
import * as mrl from "./ui/rate-line";
import * as mr1 from "./core/recurcalc";
import * as mr2 from "./core/record";
import * as mapc from "./core/accountplans";
import * as mr3 from "./core/recurring";
import * as mr3c from "./core/catmove";
import * as mr4 from "./screens/payments";
import * as m44 from "./main";
import * as m45 from "./pc/filters";
import * as m46 from "./pc/drop";
import * as m45c from "./pc/connection";
import * as m47b from "./pc/bits";
import * as m47p from "./pc/panel";
import * as m47c from "./pc/combo";
import * as m47e from "./pc/entry-panel";
import * as m47d from "./pc/details-panel";
import * as m47 from "./pc/board";
import * as m48 from "./pc/table";
import * as m49 from "./pc/pages";
import * as m49s from "./pc/sections";
import * as m49p from "./pc/palette";
import * as m50 from "./pc/desktop";

/* For tests and debugging in the browser console: every export by name, setters for writable state. */
const modules: Record<string, any>[] = [
  mac,
  mapc,
  map,
  mav,
  mrl,
  mr1,
  mr2,
  mro,
  mdm,
  mr3,
  mr3c,
  mr4,
  mg1,
  mg2,
  mg3,
  ml1,
  ml2,
  ml3,
  ml4,
  m0,
  m1,
  m2,
  m3,
  m4,
  m5,
  m5s,
  m5w,
  m6,
  msc,
  m7,
  m8,
  m9,
  m10,
  m11,
  m11m,
  m12,
  m12s,
  m12c,
  mck,
  m13,
  m14,
  m15,
  m16,
  m17,
  m18,
  m19,
  m20,
  m21,
  m22,
  m23,
  m24,
  m25,
  m26,
  m27,
  m28,
  m29,
  m30,
  m31,
  m32,
  m33,
  m34,
  m35,
  m36,
  m37,
  m38,
  m39,
  m40,
  m41,
  m42,
  m43,
  m43d,
  m44,
  m45,
  m46,
  m45c,
  m47b,
  m47p,
  m47c,
  m47e,
  m47d,
  m47,
  m48,
  m49,
  m49s,
  m49p,
  m50,
];
const owner = (name: PropertyKey) =>
  typeof name === "string" ? modules.find(m => name in m) : undefined;
(window as any).__talers = new Proxy(
  {},
  {
    has: (_, name) => !!owner(name),
    get: (_, name) => owner(name)?.[name as string],
    set: (_, name, value) => {
      const setter = "set" + String(name)[0].toUpperCase() + String(name).slice(1),
        m = owner(setter);
      if (!m) return false;
      m[setter](value);
      return true;
    },
  }
);
