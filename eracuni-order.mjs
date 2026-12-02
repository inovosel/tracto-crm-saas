const hasText = value => typeof value === 'string' && Boolean(value.trim());
const isCode = value => hasText(value) && value.length <= 512 && !/[\u0000-\u001f\u007f]/.test(value);

function savedDraft(state, id) {
  let documents;
  try {
    documents = JSON.parse(state.tracto_sales_documents_v1 ?? '[]');
  } catch {
    return null;
  }
  if (!Array.isArray(documents)) return null;
  const order = documents.find(document => document?.id === id);
  if (!order || order.quoteOnly || order.demoScenario || order.remote || order.attempted) return null;
  return order;
}

export function savedOrderItemCode(state, id, number) {
  const order = savedDraft(state, id);
  if (!Array.isArray(order?.items) || number < 1 || number > 100 || number > order.items.length) return null;
  const code = order.items[number - 1]?.code;
  return isCode(code) ? code.trim() : '';
}

export function savedOrderReadiness(state, id) {
  const order = savedDraft(state, id);
  if (!order) return null;
  const issues = [];
  const { buyer, items } = order;
  if (!hasText(buyer?.name)) issues.push('Upiši naziv kupca.');
  if (typeof buyer?.taxNumber !== 'string' || !/^\d{11}$/.test(buyer.taxNumber.trim())) {
    issues.push('Upiši OIB kupca s 11 znamenki.');
  }
  if (buyer?.country !== 'HR') issues.push('Za ovaj postupak odaberi državu HR.');
  if (!hasText(buyer?.street) || !hasText(buyer?.city) ||
      typeof buyer?.postalCode !== 'string' || !/^\d{5}$/.test(buyer.postalCode.trim())) {
    issues.push('Upiši ulicu, mjesto i peteroznamenkasti poštanski broj kupca.');
  }
  if (!Array.isArray(items) || items.length < 1 || items.length > 100) {
    issues.push('Narudžba treba imati od 1 do 100 stavki.');
  } else {
    for (const [index, item] of items.entries()) {
      const fields = [];
      if (!isCode(item?.code)) fields.push('šifra artikla');
      if (!Number.isFinite(item?.quantity) || item.quantity <= 0 || item.quantity > 999999) fields.push('količina');
      if (!Number.isFinite(item?.netPrice) || item.netPrice < 0 || item.netPrice > 999999) fields.push('neto cijena');
      if (fields.length) issues.push(`Stavka ${index + 1} treba ispravak (${fields.join(', ')}).`);
    }
  }
  return { ready: issues.length === 0, issues };
}
