const dashboardKey = 'tracto_company_dashboard_v1';
const demoTags = new Set(['seller3-process-demo-v1', 'legacy-demo-leads-v1']);
const collections = ['tracto_demo_leads', 'tracto_demo_orders', 'tracto_sales_documents_v1', 'tracto_demo_activities'];

const dashboardFrom = state => JSON.parse(state[dashboardKey] || '{}');

export function demoStatus(state, enabled) {
  let dashboard;
  try { dashboard = dashboardFrom(state) || {}; } catch { dashboard = {}; }
  const showDemo = enabled && dashboard.processDemo?.state !== 'removed';
  return { enabled:showDemo, present:dashboard.demoCleanupVersion !== 1 &&
    (showDemo || dashboard.processDemo?.state === 'active' || Boolean(dashboard.productNewsDemoV1)) };
}

function restoreUneditedMetrics(actual, previous, demo, fields) {
  if (!actual) return;
  // The form replaces the entire set of actuals. Preserve it if it differs from the seeded set.
  if (!fields.every(key => typeof actual[key] === 'number' && Math.abs(actual[key] - ((previous?.[key] || 0) + demo[key])) < 0.000001)) return;
  for (const key of fields) {
    if (previous && Object.hasOwn(previous, key)) actual[key] = previous[key];
    else delete actual[key];
  }
}

export function removeDemoData(state) {
  const dashboard = dashboardFrom(state);
  const scenario = dashboard.processDemo;
  if (dashboard.demoCleanupVersion === 1) return { state, removed: 0 };
  const clean = { ...state };
  let removed = 0;
  for (const key of collections) {
    if (state[key] === undefined) continue;
    const records = JSON.parse(state[key]);
    if (!Array.isArray(records)) throw new Error('Invalid collection');
    const keep = records.filter(record => !demoTags.has(record?.demoScenario));
    removed += records.length - keep.length;
    if (keep.length !== records.length) clean[key] = JSON.stringify(keep);
  }
  if (scenario?.state === 'active' && scenario.metrics) {
    const { day, week, previousDaily, previousWeekly, metrics } = scenario;
    const fields = Object.keys(metrics).filter(key => ['sales','newSales','calls','contacts','meetings','offers'].includes(key) && Number.isFinite(metrics[key]));
    if (fields.length) {
      const days = dashboard.dailyResults?.[day];
      const daily = days?.['3'];
      const results = dashboard.weeks?.[week]?.results;
      const weekly = results?.['3'];
      restoreUneditedMetrics(daily, previousDaily, metrics, fields);
      restoreUneditedMetrics(weekly?.actual, previousWeekly?.actual, metrics, fields);
      if (daily?.demoScenario === 'seller3-process-demo-v1') delete daily.demoScenario;
      if (daily && !Object.keys(daily).length) delete days['3'];
      if (weekly?.actual && !Object.keys(weekly.actual).length) delete weekly.actual;
      if (weekly && !Object.keys(weekly).length) delete results['3'];
    }
  }
  delete dashboard.productNewsDemoV1;
  dashboard.processDemo = { state: 'removed' };
  dashboard.demoCleanupVersion = 1;
  clean[dashboardKey] = JSON.stringify(dashboard);
  return { state: clean, removed };
}
