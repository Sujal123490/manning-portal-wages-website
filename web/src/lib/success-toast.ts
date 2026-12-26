export function announceSuccessMessage(message: string) {
  if (typeof window === 'undefined' || !message.trim()) return;
  window.dispatchEvent(new CustomEvent('seaspan:success', { detail: { message, key: `${Date.now()}-${Math.random()}` } }));
}

export function announceApiSuccess(path: string, method = 'GET') {
  if (typeof window === 'undefined') return;
  const verb = method.toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(verb)) return;
  const route = path.toLowerCase();
  let message = 'Changes saved successfully.';
  if (route.includes('/wage-report')) message = 'Wage report generated.';
  else if (route.includes('/access/') && verb === 'DELETE') message = 'Access revoked successfully.';
  else if (route.includes('/access')) message = 'Access settings saved successfully.';
  else if (route.includes('/components/import-preview')) message = 'Wage import preview generated.';
  else if (route.includes('/components')) message = 'Wage components saved successfully.';
  else if (route.includes('/publish')) message = 'CBA published successfully.';
  else if (route.includes('/approve')) message = 'CBA approved successfully.';
  else if (route.includes('/submit')) message = 'CBA submitted for review.';
  else if (route.includes('/reject')) message = 'CBA returned to draft.';
  else if (route.includes('/archive')) message = 'CBA archived successfully.';
  else if (route.includes('/draft') && verb === 'DELETE') message = 'Draft version deleted.';
  else if (route.includes('/masters/') && verb === 'DELETE') message = 'Complete CBA deleted.';
  else if (route.includes('/masters/') && route.includes('/versions') && verb === 'POST') message = 'New CBA draft version created successfully.';
  else if (route.includes('/masters') && verb === 'POST') message = 'New CBA created successfully.';
  else if (route.includes('/import/preview')) message = 'Workbook analysis completed.';
  else if (route.includes('/import/commit')) message = 'Excel workbook imported successfully.';
  else if (route.includes('/import')) message = 'Import completed successfully.';
  else if (route.includes('/fpd')) message = 'FPD Manual action completed successfully.';
  else if (route.includes('/admin')) message = 'Administration changes saved successfully.';
  else if (route.includes('/auth')) message = 'Account action completed successfully.';
  announceSuccessMessage(message);
}
