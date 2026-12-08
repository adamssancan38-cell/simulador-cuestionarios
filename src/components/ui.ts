/** Clases compartidas para mantener un aspecto uniforme. */
export const card = "rounded-xl border border-slate-200 bg-white p-4 sm:p-6";
export const input =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[15px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-100";
const btn =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-4 text-[15px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-45";
export const btnPrimary = `${btn} bg-blue-800 text-white hover:bg-blue-900 active:bg-blue-950`;
export const btnSecondary = `${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 active:bg-slate-100`;
export const btnDanger = `${btn} bg-rose-700 text-white hover:bg-rose-800`;
export const btnSuccess = `${btn} bg-emerald-700 text-white hover:bg-emerald-800`;
