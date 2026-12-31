/**
 * Late binding. Every import points to a module that comes earlier in app.ts, so modules evaluate in
 * that order; the few calls that go the other way (into screens, the main loop or the computer
 * page) look the function up here at call time. The types are taken from the providing modules.
 */
export interface Late {
  entryPanel: typeof import("./pc/entry-panel").entryPanel;
  recordPanel: typeof import("./pc/details-panel").recordPanel;
  accountPanel: typeof import("./pc/details-panel").accountPanel;
  pcOpenAccount: typeof import("./pc/pages").pcOpenAccount;
  takeChanges: typeof import("./data/sync").takeChanges;
  sendChanges: typeof import("./data/sync").sendChanges;
  restoreUnsent: typeof import("./data/sync").restoreUnsent;
  showConflicts: typeof import("./ui/conflicts").showConflicts;
  applyTheme: typeof import("./ui/theme").applyTheme;
  syncShown: typeof import("./ui/pclink").syncShown;
  closeDrawer: typeof import("./ui/drawer").closeDrawer;
  syncDrawerTab: typeof import("./ui/drawer").syncDrawerTab;
  computerReminder: typeof import("./screens/payments").computerReminder;
  paymentsScreen: typeof import("./screens/payments").paymentsScreen;
  syncReminders: typeof import("./screens/payments").syncReminders;
  yearLine: typeof import("./screens/account-view").yearLine;
  accountTapCard: typeof import("./screens/account-view").accountTapCard;
  tapAccount: typeof import("./screens/account-view").tapAccount;
  ratesCard: typeof import("./data/rates").ratesCard;
  accountPlan: typeof import("./screens/account-plans").accountPlan;
  newAccountCard: typeof import("./screens/accounts-edit").newAccountCard;
  hasPlan: typeof import("./screens/account-plans").hasPlan;
  accountNotes: typeof import("./screens/account-plans").accountNotes;
  dueItems: typeof import("./screens/account-plans").dueItems;
  owesCard: typeof import("./screens/account-plans").owesCard;
  upcomingBlock: typeof import("./screens/payments").upcomingBlock;
  dropLoanCharts: typeof import("./screens/loans").dropLoanCharts;
  loanPaySheet: typeof import("./screens/loan-pay").loanPaySheet;
  loanList: typeof import("./core/loans").loans;
  loanName: typeof import("./screens/loans").loanName;
  loansBlock: typeof import("./screens/loans").loansBlock;
  loansScreen: typeof import("./screens/loans").loansScreen;
  goalName: typeof import("./screens/goals").goalName;
  goalsBlock: typeof import("./screens/goals").goalsBlock;
  goalsScreen: typeof import("./screens/goals").goalsScreen;
  CHART_INFO: typeof import("./screens/stats-info").CHART_INFO;
  DATAS: typeof import("./screens/builder-data").DATAS;
  DIMS: typeof import("./screens/builder-data").DIMS;
  LAYOUTS: typeof import("./screens/settings").LAYOUTS;
  MEASURES: typeof import("./screens/builder-data").MEASURES;
  aboutChart: typeof import("./screens/stats-info").aboutChart;
  aboutScreen: typeof import("./screens/about").aboutScreen;
  adoptDetails: typeof import("./data/moneymanager").adoptDetails;
  assistantSettings: typeof import("./screens/chat").assistantSettings;
  backupSettings: typeof import("./screens/settings-pages").backupSettings;
  blocks: typeof import("./screens/settings").blocks;
  budgetBlock: typeof import("./screens/budget").budgetBlock;
  budgetFor: typeof import("./screens/budget").budgetFor;
  budgetScreen: typeof import("./screens/budget").budgetScreen;
  builder: typeof import("./screens/builder").builder;
  calendarSettings: typeof import("./screens/settings-pages").calendarSettings;
  capitalCard: typeof import("./screens/capital").capitalCard;
  catName: typeof import("./core/categories").catName;
  categorySheet: typeof import("./screens/categories").categorySheet;
  chartInfo: typeof import("./screens/stats-catalog").chartInfo;
  chartRow: typeof import("./screens/stats-catalog").chartRow;
  chatCard: typeof import("./screens/chat").chatCard;
  counted: typeof import("./screens/accounts-edit").counted;
  db: typeof import("./core/model").db;
  dec: typeof import("./data/rates").dec;
  digits: typeof import("./core/currency").digits;
  draw: typeof import("./main").draw;
  drill: typeof import("./screens/stats-history").drill;
  generalSettings: typeof import("./screens/settings-pages").generalSettings;
  hasKey: typeof import("./screens/chat").hasKey;
  historyView: typeof import("./screens/stats-history").historyView;
  layout: typeof import("./screens/settings").layout;
  loanChart: typeof import("./screens/stats-loan").loanChart;
  lockSection: typeof import("./ui/lock").lockSection;
  lockState: typeof import("./ui/lock").lockState;
  navSettings: typeof import("./ui/nav").navSettings;
  openBuilder: typeof import("./screens/builder").openBuilder;
  openEntry: typeof import("./screens/records").openEntry;
  pcBlank: typeof import("./pc/filters").pcBlank;
  pcCatMulti: typeof import("./pc/drop").pcCatMulti;
  pcMulti: typeof import("./pc/drop").pcMulti;
  pcR: typeof import("./pc/table").pcR;
  pcSection: typeof import("./ui/pclink").pcSection;
  pcSel: typeof import("./pc/drop").pcSel;
  pickMany: typeof import("./screens/builder").pickMany;
  record: typeof import("./screens/records").record;
  renderCustom: typeof import("./screens/builder-data").renderCustom;
  resetScreen: typeof import("./screens/reset").resetScreen;
  save: typeof import("./data/storage").save;
  searchText: typeof import("./ui/details").searchText;
  setDrill: typeof import("./screens/stats-history").setDrill;
  setLayout: typeof import("./screens/settings").setLayout;
  setPcPeriod: typeof import("./pc/table").setPcPeriod;
  settingsHome: typeof import("./screens/settings-pages").settingsHome;
  sym: typeof import("./core/currency").sym;
  typeInfo: typeof import("./screens/accounts-edit").typeInfo;
  typeName: typeof import("./screens/accounts-edit").typeName;
  wc: typeof import("./screens/home").wc;
}
export const late = {} as Late;
/** Called by a later module, with getters, so a replaced function is seen at once. */
export function provide(values: Partial<Late>): void {
  Object.defineProperties(late, Object.getOwnPropertyDescriptors(values));
}
