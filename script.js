const STORAGE_KEY = 'medora-medicine-manager-v1';
const SESSION_KEY = 'medora-session-v1';
const MISSED_GRACE_PERIOD_MS = 30 * 60 * 1000;

const todayISO = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

function makeInitialData() {
  return {
    users: [
      { username: 'maria', password: 'care123', name: 'Maria Reyes', age: '68', contact: '(555) 010-2640', email: 'maria@example.com', disease: 'High blood pressure', role: 'Patient' },
      { username: 'admin', password: 'admin123', name: 'Care administrator', age: '', contact: '', email: 'admin@example.com', disease: '', role: 'Admin' },
    ],
    medicines: [
      { id: 'MED-1001', username: 'maria', name: 'Amlodipine', dosage: '5 mg', frequency: 'Once daily', startDate: '2025-03-10', endDate: '', schedulingTime: '08:00', secondSchedulingTime: '', thirdSchedulingTime: '', instructions: 'Take with water.' },
      { id: 'MED-1002', username: 'maria', name: 'Metformin', dosage: '500 mg', frequency: 'Twice daily', startDate: '2025-06-02', endDate: '', schedulingTime: '08:30', secondSchedulingTime: '20:30', thirdSchedulingTime: '', instructions: 'Take with food.' },
      { id: 'MED-0992', username: 'maria', name: 'Vitamin D3', dosage: '1,000 IU', frequency: 'Once daily', startDate: '2025-01-05', endDate: '2025-02-05', schedulingTime: '09:00', secondSchedulingTime: '', thirdSchedulingTime: '', instructions: 'Course completed.' },
    ],
    alarms: [
      { id: 501, medicineId: 'MED-1001', medicineName: 'Amlodipine', username: 'maria', alarmDate: todayISO(), scheduledTime: '08:00', status: 'Due' },
      { id: 502, medicineId: 'MED-1002', medicineName: 'Metformin', username: 'maria', alarmDate: todayISO(), scheduledTime: '08:30', status: 'Due' },
      { id: 503, medicineId: 'MED-1002', medicineName: 'Metformin', username: 'maria', alarmDate: todayISO(), scheduledTime: '20:30', status: 'Due' },
    ],
    nextMedicineId: 1003,
    nextAlarmId: 504,
  };
}

function loadData() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return makeInitialData();
  const parsed = JSON.parse(saved);
  if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.medicines) || !Array.isArray(parsed.alarms)) {
    throw new Error('Saved demo data is invalid. Clear this site’s local storage and reload to reset it.');
  }
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayISO = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
  const today = todayISO();
  parsed.medicines = parsed.medicines.map((medicine) => {
    const normalized = { ...medicine };
    if (normalized.frequency === 'Other') normalized.frequency = 'Once daily';
    if (!normalized.secondSchedulingTime && normalized.frequency === 'Twice daily') {
      const [hours, minutes] = (normalized.schedulingTime || '08:00').split(':').map(Number);
      normalized.secondSchedulingTime = `${String((hours + 12) % 24).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
    }
    if (!normalized.thirdSchedulingTime && normalized.frequency === 'Three times daily') {
      const [hours, minutes] = (normalized.schedulingTime || '08:00').split(':').map(Number);
      normalized.secondSchedulingTime = normalized.secondSchedulingTime
        || `${String((hours + 8) % 24).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
      normalized.thirdSchedulingTime = `${String((hours + 16) % 24).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
    }
    if (normalized.active === false && (!normalized.endDate || normalized.endDate >= today)) {
      normalized.endDate = normalized.startDate < today ? yesterdayISO : normalized.startDate;
    }
    delete normalized.time;
    delete normalized.active;
    return normalized;
  });
  parsed.alarms.forEach((alarm) => delete alarm.time);
  return parsed;
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function showToast(message) {
  const region = document.getElementById('toastRegion');
  if (!region) return;
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  region.append(toast);
  window.setTimeout(() => toast.remove(), 3500);
}

let data;
let currentUser = null;
let medicineFilter = 'current';
let alarmHistoryFilter = 'all';
let searchQuery = '';
let editingMedicineId = null;
let editingUsername = null;

try {
  data = loadData();
  const username = sessionStorage.getItem(SESSION_KEY);
  currentUser = data.users.find((user) => user.username === username) || null;
} catch (error) {
  data = makeInitialData();
  window.setTimeout(() => showToast(error.message || 'Could not load saved demo data.'), 0);
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch (error) {
    showToast(`Could not save your changes: ${error.message}`);
    return false;
  }
}

window.setInterval(() => {
  if (currentUser && synchronizeAlarms()) {
    saveData();
    renderShellData();
    renderPageContent();
  }
}, 60_000);

function getMyMedicines(username = currentUser?.username) {
  return data.medicines.filter((medicine) => medicine.username === username);
}

function getMyAlarms(username = currentUser?.username) {
  return data.alarms
    .filter((alarm) => alarm.username === username)
    .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));
}

function dateLabel(date) {
  if (!date) return 'Ongoing';
  const parsed = new Date(`${date}T12:00:00`);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatTime(time) {
  if (!time) return '—';
  const [hours, minutes] = time.split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return time;
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function currentMedicine(medicine) {
  const today = todayISO();
  return medicine.startDate <= today && (!medicine.endDate || medicine.endDate >= today);
}

function medicineStatus(medicine) {
  const today = todayISO();
  if (medicine.startDate > today) return 'Upcoming';
  return medicine.endDate && medicine.endDate < today ? 'Past' : 'Current';
}

function medicineDoseCount(frequency) {
  if (frequency === 'Once daily') return 1;
  if (frequency === 'Twice daily') return 2;
  if (frequency === 'Three times daily') return 3;
  return 0;
}

function medicineScheduledTimes(medicine) {
  return [medicine.schedulingTime, medicine.secondSchedulingTime, medicine.thirdSchedulingTime]
    .slice(0, medicineDoseCount(medicine.frequency))
    .filter(Boolean);
}

function formatMedicineSchedule(medicine) {
  const times = medicineScheduledTimes(medicine);
  return times.length ? times.map(formatTime).join(', ') : 'As needed';
}

function canManageMedicine(medicine) {
  return currentUser?.role === 'Admin' || medicine.username === currentUser?.username;
}

function medicineCard(medicine, showActions = false) {
  const user = data.users.find((candidate) => candidate.username === medicine.username);
  const status = medicineStatus(medicine);
  return `<article class="medicine-card">
    <div class="medicine-top"><span class="pill-icon" aria-hidden="true">⌁</span><div class="medicine-title"><h3>${escapeHTML(medicine.name)}</h3><p>${escapeHTML(medicine.id)}${user ? ` · ${escapeHTML(user.name)}` : ''}</p></div><span class="tag ${status === 'Past' ? 'past' : ''}">${status}</span></div>
    <div class="medicine-details">
      <div><span class="detail-label">Dosage</span><span class="detail-value">${escapeHTML(medicine.dosage)}</span></div>
      <div><span class="detail-label">Frequency</span><span class="detail-value">${escapeHTML(medicine.frequency)}</span></div>
      <div><span class="detail-label">Schedule</span><span class="detail-value">${escapeHTML(formatMedicineSchedule(medicine))}</span></div>
      <div><span class="detail-label">Start — end date</span><span class="detail-value">${escapeHTML(dateLabel(medicine.startDate))} — ${escapeHTML(dateLabel(medicine.endDate))}</span></div>
    </div>
    ${medicine.instructions ? `<p class="medicine-note">${escapeHTML(medicine.instructions)}</p>` : ''}
    ${showActions ? `<div class="card-actions"><button class="button button-small" type="button" data-action="edit-medicine" data-id="${escapeHTML(medicine.id)}">Edit</button><button class="button button-danger button-small" type="button" data-action="delete-medicine" data-id="${escapeHTML(medicine.id)}">Delete</button></div>` : ''}
  </article>`;
}

function emptyMessage(message, tableColumns = 0) {
  if (tableColumns) return `<tr><td colspan="${tableColumns}"><div class="empty-state">${escapeHTML(message)}</div></td></tr>`;
  return `<div class="empty-state"><span class="empty-icon" aria-hidden="true">✚</span>${escapeHTML(message)}</div>`;
}

function reminderRows(alarms, adminMode = false) {
  if (!alarms.length) return emptyMessage('No medicine reminders for today.');
  return alarms.map((alarm) => {
    const user = data.users.find((candidate) => candidate.username === alarm.username);
    const statusClass = alarm.status.toLowerCase();
    const markTaken = alarm.status === 'Due' && !adminMode
      ? `<button class="button button-primary button-small" type="button" data-action="mark-taken" data-id="${escapeHTML(alarm.id)}">Mark taken</button>`
      : '';
    return `<article class="reminder-row"><span class="reminder-time">${escapeHTML(formatTime(alarm.scheduledTime))}</span><span class="reminder-name"><strong>${escapeHTML(alarm.medicineName)}</strong><small>${adminMode && user ? `${escapeHTML(user.name)} · ` : ''}${escapeHTML(alarm.medicineId)}</small></span><span class="reminder-actions">${markTaken}<span class="tag ${statusClass}">${escapeHTML(alarm.status)}</span></span></article>`;
  }).join('');
}

function renderPatientDashboard() {
  const medicines = getMyMedicines();
  const current = medicines.filter(currentMedicine);
  const past = medicines.filter((medicine) => medicineStatus(medicine) === 'Past');
  const todaysAlarms = getMyAlarms().filter((alarm) => alarm.alarmDate === todayISO());
  const due = todaysAlarms.filter((alarm) => alarm.status === 'Due');
  const filtered = current.filter((medicine) => `${medicine.name} ${medicine.id} ${medicine.dosage} ${medicine.frequency}`.toLowerCase().includes(searchQuery));
  document.getElementById('patientFirstName').textContent = currentUser.name.split(' ')[0];
  document.getElementById('currentMedicineCount').textContent = current.length;
  document.getElementById('pastMedicineCount').textContent = past.length;
  document.getElementById('dueReminderCount').textContent = due.length;
  document.getElementById('patientMedicineList').innerHTML = filtered.length
    ? filtered.map((medicine) => medicineCard(medicine, true)).join('')
    : emptyMessage(searchQuery ? 'No medicines match your search.' : 'No current medicines have been added to your record.');
  document.getElementById('todayReminderList').innerHTML = reminderRows(todaysAlarms.slice(0, 4));
}

function renderHistory() {
  const medicines = getMyMedicines().filter((medicine) => {
    if (medicineFilter === 'all') return true;
    return medicineFilter === 'current'
      ? medicineStatus(medicine) === 'Current'
      : medicineStatus(medicine) === 'Past';
  });
  const filtered = medicines.filter((medicine) => `${medicine.name} ${medicine.id} ${medicine.dosage} ${medicine.frequency}`.toLowerCase().includes(searchQuery));
  document.querySelectorAll('[data-filter]').forEach((button) => {
    button.classList.toggle('active', button.dataset.filter === medicineFilter);
  });
  document.getElementById('medicineHistoryList').innerHTML = filtered.length
    ? filtered.map((medicine) => medicineCard(medicine, true)).join('')
    : emptyMessage(searchQuery ? 'No medicine records match your search.' : 'There are no medicines in this section yet.');
}

function renderReminders() {
  const isAdmin = currentUser.role === 'Admin';
  const alarms = (isAdmin ? data.alarms : getMyAlarms()).filter((alarm) => {
    const user = data.users.find((candidate) => candidate.username === alarm.username);
    return alarm.alarmDate === todayISO()
      && `${alarm.medicineName} ${alarm.medicineId} ${alarm.username} ${user?.name || ''}`.toLowerCase().includes(searchQuery);
  });
  document.getElementById('reminderList').innerHTML = reminderRows(alarms, isAdmin);
  renderReminderHistory();
}

function renderReminderHistory() {
  const isAdmin = currentUser.role === 'Admin';
  const records = (isAdmin ? data.alarms : getMyAlarms())
    .filter((alarm) => alarm.status === 'Taken' || alarm.status === 'Missed')
    .filter((alarm) => alarmHistoryFilter === 'all' || alarm.status === alarmHistoryFilter)
    .filter((alarm) => {
      const user = data.users.find((candidate) => candidate.username === alarm.username);
      return `${alarm.medicineName} ${alarm.medicineId} ${alarm.username} ${user?.name || ''}`.toLowerCase().includes(searchQuery);
    })
    .sort((a, b) => `${b.alarmDate}T${b.scheduledTime}`.localeCompare(`${a.alarmDate}T${a.scheduledTime}`));

  document.querySelectorAll('[data-alarm-filter]').forEach((button) => {
    button.classList.toggle('active', button.dataset.alarmFilter === alarmHistoryFilter);
  });
  const rows = records.slice(0, 100).map((alarm) => {
    const user = data.users.find((candidate) => candidate.username === alarm.username);
    const patientColumn = isAdmin ? `<td>${escapeHTML(user?.name || alarm.username)}</td>` : '';
    return `<tr><td>${escapeHTML(dateLabel(alarm.alarmDate))}</td><td>${escapeHTML(formatTime(alarm.scheduledTime))}</td>${patientColumn}<td><span class="table-title">${escapeHTML(alarm.medicineName)}</span><span class="table-subtitle">${escapeHTML(alarm.medicineId)}</span></td><td><span class="tag ${alarm.status.toLowerCase()}">${escapeHTML(alarm.status)}</span></td></tr>`;
  }).join('');
  document.getElementById('reminderHistoryList').innerHTML = rows
    || emptyMessage('No taken or missed reminders match this filter.', isAdmin ? 5 : 4);
}

function renderAdminDashboard() {
  const patients = data.users.filter((user) => user.role === 'Patient');
  const current = data.medicines.filter(currentMedicine);
  const due = data.alarms.filter((alarm) => alarm.alarmDate === todayISO() && alarm.status === 'Due');
  const filtered = current.filter((medicine) => {
    const user = data.users.find((candidate) => candidate.username === medicine.username);
    return `${medicine.name} ${medicine.id} ${medicine.username} ${user?.name || ''}`.toLowerCase().includes(searchQuery);
  });
  document.getElementById('adminPatientCount').textContent = patients.length;
  document.getElementById('adminMedicineCount').textContent = current.length;
  document.getElementById('adminDueCount').textContent = due.length;
  document.getElementById('adminMedicineRows').innerHTML = filtered.length
    ? filtered.map((medicine) => {
      const user = data.users.find((candidate) => candidate.username === medicine.username);
      return `<tr><td><span class="table-title">${escapeHTML(medicine.name)}</span><span class="table-subtitle">${escapeHTML(medicine.id)}</span></td><td>${escapeHTML(user?.name || medicine.username)}<span class="table-subtitle">${escapeHTML(medicine.username)}</span></td><td>${escapeHTML(medicine.dosage)}</td><td>${escapeHTML(medicine.frequency)}</td><td>${escapeHTML(formatMedicineSchedule(medicine))}</td><td><span class="tag">Current</span></td><td><div class="row-actions"><button class="button button-small" type="button" data-action="edit-medicine" data-id="${escapeHTML(medicine.id)}">Edit</button><button class="button button-danger button-small" type="button" data-action="delete-medicine" data-id="${escapeHTML(medicine.id)}">Delete</button></div></td></tr>`;
    }).join('')
    : emptyMessage('No medicines match your search.', 7);
  document.getElementById('adminReminderList').innerHTML = reminderRows(due.slice(0, 5), true);
}

function renderPatients() {
  const patients = data.users.filter((user) => user.role === 'Patient' && `${user.name} ${user.username} ${user.email} ${user.disease}`.toLowerCase().includes(searchQuery));
  document.getElementById('patientCount').textContent = patients.length;
  document.getElementById('patientRows').innerHTML = patients.length
    ? patients.map((user) => `<tr><td><span class="table-title">${escapeHTML(user.name)}</span><span class="table-subtitle">${escapeHTML(user.username)} · ${escapeHTML(user.email)}</span></td><td>${escapeHTML(user.age || '—')}</td><td>${escapeHTML(user.contact || '—')}</td><td>${escapeHTML(user.disease || '—')}</td><td><div class="row-actions"><button class="button button-small" type="button" data-action="edit-user" data-id="${escapeHTML(user.username)}">Edit</button><button class="button button-danger button-small" type="button" data-action="delete-user" data-id="${escapeHTML(user.username)}">Delete</button></div></td></tr>`).join('')
    : emptyMessage('No patient records match your search.', 5);
}

function renderMedicines() {
  const medicines = data.medicines.filter((medicine) => {
    const user = data.users.find((candidate) => candidate.username === medicine.username);
    return `${medicine.name} ${medicine.id} ${medicine.username} ${user?.name || ''}`.toLowerCase().includes(searchQuery);
  });
  document.getElementById('medicineCount').textContent = medicines.length;
  document.getElementById('medicineRows').innerHTML = medicines.length
    ? medicines.map((medicine) => {
      const user = data.users.find((candidate) => candidate.username === medicine.username);
      const status = medicineStatus(medicine);
      return `<tr><td><span class="table-title">${escapeHTML(medicine.name)}</span><span class="table-subtitle">${escapeHTML(medicine.id)} · ${escapeHTML(medicine.dosage)}</span></td><td>${escapeHTML(user?.name || medicine.username)}<span class="table-subtitle">${escapeHTML(medicine.username)}</span></td><td>${escapeHTML(medicine.frequency)}</td><td>${escapeHTML(formatMedicineSchedule(medicine))}</td><td>${escapeHTML(dateLabel(medicine.startDate))} – ${escapeHTML(dateLabel(medicine.endDate))}</td><td><span class="tag ${status === 'Past' ? 'past' : ''}">${status}</span></td><td><div class="row-actions"><button class="button button-small" type="button" data-action="edit-medicine" data-id="${escapeHTML(medicine.id)}">Edit</button><button class="button button-danger button-small" type="button" data-action="delete-medicine" data-id="${escapeHTML(medicine.id)}">Delete</button></div></td></tr>`;
    }).join('')
    : emptyMessage('No medicine records match your search.', 7);
}

function renderPageContent() {
  const page = document.body.dataset.page;
  if (page === 'dashboard') renderPatientDashboard();
  else if (page === 'history') renderHistory();
  else if (page === 'reminders') renderReminders();
  else if (page === 'adminDashboard') renderAdminDashboard();
  else if (page === 'patients') renderPatients();
  else if (page === 'medicines') renderMedicines();
}

function setFormValue(form, name, value) {
  form.elements.namedItem(name).value = value ?? '';
}

function updateDoseTimeFields() {
  const form = document.getElementById('medicineForm');
  if (!form) return;
  const doseCount = medicineDoseCount(form.elements.namedItem('frequency').value);
  ['schedulingTime', 'secondSchedulingTime', 'thirdSchedulingTime'].forEach((name, index) => {
    const input = form.elements.namedItem(name);
    const field = input.closest('[data-dose-field]');
    const visible = index < doseCount;
    field.hidden = !visible;
    input.required = visible;
    if (!visible) input.value = '';
  });
}

function showMedicineForm(medicine = null) {
  const form = document.getElementById('medicineForm');
  if (!form) return;
  if (medicine && !canManageMedicine(medicine)) {
    showToast('You can only manage medicines in your own record.');
    return;
  }
  editingMedicineId = medicine?.id || null;
  form.reset();
  const patientSelect = form.elements.namedItem('username');
  const patientField = patientSelect.closest('.field');
  const patientOptions = currentUser.role === 'Admin'
    ? data.users.filter((user) => user.role === 'Patient')
    : data.users.filter((user) => user.username === currentUser.username);
  patientField.hidden = currentUser.role !== 'Admin';
  patientSelect.innerHTML = '<option value="">Select a patient</option>' + patientOptions
    .map((user) => `<option value="${escapeHTML(user.username)}">${escapeHTML(user.name)} (${escapeHTML(user.username)})</option>`)
    .join('');
  setFormValue(form, 'username', medicine?.username || currentUser.username);
  setFormValue(form, 'name', medicine?.name || '');
  setFormValue(form, 'id', medicine?.id || `MED-${data.nextMedicineId}`);
  setFormValue(form, 'dosage', medicine?.dosage || '');
  setFormValue(form, 'frequency', medicine?.frequency || 'Once daily');
  updateDoseTimeFields();
  setFormValue(form, 'startDate', medicine?.startDate || todayISO());
  setFormValue(form, 'endDate', medicine?.endDate || '');
  setFormValue(form, 'schedulingTime', medicine?.schedulingTime || '08:00');
  setFormValue(form, 'secondSchedulingTime', medicine?.secondSchedulingTime || '');
  setFormValue(form, 'thirdSchedulingTime', medicine?.thirdSchedulingTime || '');
  setFormValue(form, 'instructions', medicine?.instructions || '');
  form.elements.namedItem('id').readOnly = true;
  document.getElementById('medicineModalTitle').textContent = medicine ? 'Update medicine record' : 'Add a medicine';
  form.querySelector('[type="submit"]').textContent = medicine ? 'Save changes' : 'Add medicine';
  document.getElementById('medicineFormError').textContent = '';
  document.getElementById('medicineModal').hidden = false;
  form.elements.namedItem('username').focus();
}

function closeModals() {
  document.querySelectorAll('.modal-backdrop').forEach((modal) => {
    modal.hidden = true;
  });
  editingMedicineId = null;
  editingUsername = null;
}

function addMedicineAlarms(medicine) {
  const times = medicineScheduledTimes(medicine);
  let added = false;
  for (const scheduledTime of new Set(times)) {
    const exists = data.alarms.some((alarm) => alarm.medicineId === medicine.id
      && alarm.alarmDate === todayISO()
      && alarm.scheduledTime === scheduledTime);
    if (exists) continue;
    data.alarms.push({
      id: data.nextAlarmId++,
      medicineId: medicine.id,
      medicineName: medicine.name,
      username: medicine.username,
      alarmDate: todayISO(),
      scheduledTime,
      status: 'Due',
    });
    added = true;
  }
  return added;
}

function synchronizeAlarms() {
  const today = todayISO();
  let changed = false;
  for (const medicine of data.medicines) {
    if (!currentMedicine(medicine) || (medicine.startDate && medicine.startDate > today)) continue;
    if (addMedicineAlarms(medicine)) changed = true;
  }
  const now = new Date();
  for (const alarm of data.alarms) {
    if (alarm.status !== 'Due') continue;
    const scheduled = new Date(`${alarm.alarmDate}T${alarm.scheduledTime}:00`);
    if (!Number.isNaN(scheduled.getTime())
      && scheduled.getTime() + MISSED_GRACE_PERIOD_MS <= now.getTime()) {
      alarm.status = 'Missed';
      changed = true;
    }
  }
  return changed;
}

function saveMedicine(form) {
  const values = Object.fromEntries(new FormData(form).entries());
  const error = document.getElementById('medicineFormError');
  const id = String(values.id).trim();
  const duplicate = data.medicines.some((entry) => entry.id.toLowerCase() === id.toLowerCase() && entry.id !== editingMedicineId);
  const targetUsername = currentUser.role === 'Admin' ? values.username : currentUser.username;
  const existing = data.medicines.find((entry) => entry.id === editingMedicineId);
  if (existing && !canManageMedicine(existing)) {
    error.textContent = 'You can only update medicines in your own record.';
    return;
  }
  if (!data.users.some((user) => user.username === targetUsername && user.role === 'Patient')) {
    error.textContent = 'Select an existing patient account.';
    return;
  }
  if (duplicate) {
    error.textContent = 'That medicine ID is already in use.';
    return;
  }
  if (values.endDate && values.endDate < values.startDate) {
    error.textContent = 'End date cannot be before the start date.';
    return;
  }

  const record = {
    id,
    username: String(targetUsername),
    name: String(values.name).trim(),
    dosage: String(values.dosage).trim(),
    frequency: String(values.frequency),
    startDate: String(values.startDate),
    endDate: String(values.endDate || ''),
    schedulingTime: String(values.schedulingTime || ''),
    secondSchedulingTime: String(values.secondSchedulingTime || ''),
    thirdSchedulingTime: String(values.thirdSchedulingTime || ''),
    instructions: String(values.instructions || '').trim(),
  };
  if (!['Once daily', 'Twice daily', 'Three times daily', 'As needed'].includes(record.frequency)) {
    error.textContent = 'Select a supported medicine frequency.';
    return;
  }
  const doseCount = medicineDoseCount(record.frequency);
  const scheduledTimes = [record.schedulingTime, record.secondSchedulingTime, record.thirdSchedulingTime];
  const activeTimes = scheduledTimes.slice(0, doseCount);
  if (scheduledTimes.slice(doseCount).some(Boolean)) {
    error.textContent = 'Clear times for doses not included in the selected frequency.';
    return;
  }
  if (activeTimes.some((time) => !/^\d{2}:\d{2}$/.test(time))) {
    error.textContent = 'Enter a scheduled time for every daily dose.';
    return;
  }
  if (new Set(activeTimes).size !== activeTimes.length) {
    error.textContent = 'Each daily dose must have a different scheduled time.';
    return;
  }
  if (existing) {
    const previousId = existing.id;
    Object.assign(existing, record);
    data.alarms = data.alarms.filter((alarm) => alarm.medicineId !== previousId
      || alarm.status !== 'Due'
      || alarm.alarmDate < todayISO());
  } else {
    data.medicines.unshift(record);
    data.nextMedicineId += 1;
  }
  if (currentMedicine(record) && (!record.startDate || record.startDate <= todayISO())) addMedicineAlarms(record);
  saveData();
  closeModals();
  renderPageContent();
  showToast(existing ? 'Medicine record updated.' : 'Medicine added to the patient record.');
}

function showPatientForm(user = null) {
  const form = document.getElementById('patientForm');
  if (!form) return;
  editingUsername = user?.username || null;
  form.reset();
  for (const name of ['name', 'username', 'age', 'contact', 'email', 'disease']) {
    setFormValue(form, name, user?.[name] || '');
  }
  const usernameInput = form.elements.namedItem('username');
  const passwordInput = form.elements.namedItem('password');
  usernameInput.readOnly = Boolean(user);
  passwordInput.required = !user;
  document.getElementById('temporaryPasswordField').hidden = Boolean(user);
  document.getElementById('patientModalTitle').textContent = user ? 'Update patient profile' : 'Add a patient';
  form.querySelector('[type="submit"]').textContent = user ? 'Save changes' : 'Create patient';
  document.getElementById('patientFormError').textContent = '';
  document.getElementById('patientModal').hidden = false;
  usernameInput.focus();
}

function savePatient(form) {
  const values = Object.fromEntries(new FormData(form).entries());
  const error = document.getElementById('patientFormError');
  const username = String(values.username).trim();
  if (!editingUsername && data.users.some((user) => user.username.toLowerCase() === username.toLowerCase())) {
    error.textContent = 'That username is already in use.';
    return;
  }
  const profile = {
    name: String(values.name).trim(),
    age: String(values.age || ''),
    contact: String(values.contact || '').trim(),
    email: String(values.email || '').trim(),
    disease: String(values.disease || '').trim(),
  };
  const user = data.users.find((entry) => entry.username === editingUsername);
  if (user) {
    Object.assign(user, profile);
  } else {
    data.users.push({ ...profile, username, password: String(values.password), role: 'Patient' });
  }
  saveData();
  closeModals();
  renderPatients();
  showToast(user ? 'Patient profile updated.' : 'Patient account created.');
}

function renderShellData() {
  document.querySelectorAll('[data-role-nav], [data-role-label], [data-for-role]').forEach((element) => {
    element.hidden = element.dataset.roleNav !== currentUser.role
      && element.dataset.roleLabel !== currentUser.role
      && element.dataset.forRole !== currentUser.role;
  });
  document.querySelectorAll('[data-nav-page]').forEach((link) => {
    const active = link.dataset.navPage === document.body.dataset.page;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  document.querySelectorAll('[data-user-name]').forEach((element) => {
    element.textContent = currentUser.name;
  });
  document.querySelectorAll('[data-user-role]').forEach((element) => {
    element.textContent = currentUser.role === 'Admin' ? 'Administrator' : 'Patient account';
  });
  const initials = currentUser.name.split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase();
  document.querySelectorAll('[data-user-initials]').forEach((element) => {
    element.textContent = initials;
  });
  document.querySelectorAll('[data-today-date]').forEach((element) => {
    element.textContent = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  });
  document.querySelectorAll('#patientReminderCount').forEach((element) => {
    element.textContent = getMyAlarms().filter((alarm) => alarm.status === 'Due').length;
  });
  const workspaceLabel = document.querySelector('[data-workspace-label]');
  if (workspaceLabel) workspaceLabel.textContent = currentUser.role === 'Admin' ? 'Admin workspace' : 'My care';
}

function homeForRole(user) {
  return user.role === 'Admin' ? 'admin-dashboard.html' : 'dashboard.html';
}

function initializePage() {
  const page = document.body.dataset.page;
  if (page === 'auth' || page === 'register') {
    if (currentUser) window.location.replace(homeForRole(currentUser));
    return;
  }
  if (!currentUser) {
    window.location.replace('index.html');
    return;
  }
  if ((currentUser.role === 'Patient' && ['adminDashboard', 'patients', 'medicines'].includes(page))
    || (currentUser.role === 'Admin' && ['dashboard', 'history'].includes(page))) {
    window.location.replace(homeForRole(currentUser));
    return;
  }
  renderShellData();
  if (synchronizeAlarms()) saveData();
  renderPageContent();

  const search = document.querySelector('[data-search-input]');
  if (search) {
    search.addEventListener('input', () => {
      searchQuery = search.value.trim().toLowerCase();
      renderPageContent();
    });
  }
}

document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;

  const filter = target.closest('[data-filter]');
  if (filter) {
    medicineFilter = filter.dataset.filter;
    renderHistory();
    return;
  }

  const alarmFilter = target.closest('[data-alarm-filter]');
  if (alarmFilter) {
    alarmHistoryFilter = alarmFilter.dataset.alarmFilter;
    renderReminderHistory();
    return;
  }

  const action = target.closest('[data-action]');
  if (!action) return;
  const id = action.dataset.id;
  if (action.dataset.action === 'toggle-password') {
    const input = action.parentElement.querySelector('input');
    input.type = input.type === 'password' ? 'text' : 'password';
    action.textContent = input.type === 'password' ? 'Show' : 'Hide';
  } else if (action.dataset.action === 'logout') {
    sessionStorage.removeItem(SESSION_KEY);
    window.location.href = 'index.html';
  } else if (action.dataset.action === 'menu') {
    document.getElementById('sidebar')?.classList.toggle('open');
  } else if (action.dataset.action === 'close-modal') {
    closeModals();
  } else if (action.dataset.action === 'add-medicine') {
    if (currentUser.role === 'Admin' && !data.users.some((user) => user.role === 'Patient')) showToast('Add a patient account before creating a medicine record.');
    else showMedicineForm();
  } else if (action.dataset.action === 'edit-medicine') {
    const medicine = data.medicines.find((entry) => entry.id === id);
    if (medicine && canManageMedicine(medicine)) showMedicineForm(medicine);
    else showToast('You can only manage medicines in your own record.');
  } else if (action.dataset.action === 'delete-medicine') {
    const medicine = data.medicines.find((entry) => entry.id === id);
    if (medicine && !canManageMedicine(medicine)) {
      showToast('You can only manage medicines in your own record.');
    } else if (medicine && window.confirm(`Delete ${medicine.name} from this patient’s medicine record?`)) {
      data.medicines = data.medicines.filter((entry) => entry.id !== id);
      data.alarms = data.alarms.filter((alarm) => alarm.medicineId !== id);
      saveData();
      renderPageContent();
      showToast('Medicine record deleted.');
    }
  } else if (action.dataset.action === 'add-user') {
    showPatientForm();
  } else if (action.dataset.action === 'edit-user') {
    const user = data.users.find((entry) => entry.username === id && entry.role === 'Patient');
    if (user) showPatientForm(user);
  } else if (action.dataset.action === 'delete-user') {
    const user = data.users.find((entry) => entry.username === id && entry.role === 'Patient');
    if (user && window.confirm(`Delete ${user.name} and all associated medicine records?`)) {
      data.users = data.users.filter((entry) => entry.username !== id);
      data.medicines = data.medicines.filter((medicine) => medicine.username !== id);
      data.alarms = data.alarms.filter((alarm) => alarm.username !== id);
      saveData();
      renderPatients();
      showToast('Patient and associated records deleted.');
    }
  } else if (action.dataset.action === 'mark-taken') {
    const alarm = data.alarms.find((entry) => String(entry.id) === id && entry.username === currentUser?.username);
    if (alarm) {
      alarm.status = 'Taken';
      saveData();
      renderShellData();
      renderPageContent();
      showToast(`${alarm.medicineName} reminder marked as taken.`);
    }
  }
});

document.addEventListener('click', (event) => {
  if (event.target instanceof Element && event.target.classList.contains('modal-backdrop')) closeModals();
});

document.addEventListener('submit', (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.id === 'authForm') {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form).entries());
    const error = document.getElementById('formError');
    const username = String(values.username || '').trim();
    if (form.dataset.mode === 'signup') {
      if (data.users.some((user) => user.username.toLowerCase() === username.toLowerCase())) {
        error.textContent = 'That username is already in use.';
        return;
      }
      const user = {
        username,
        password: String(values.password),
        name: String(values.name || '').trim(),
        age: String(values.age || ''),
        contact: String(values.contact || '').trim(),
        email: String(values.email || '').trim(),
        disease: String(values.disease || '').trim(),
        role: 'Patient',
      };
      data.users.push(user);
      saveData();
      currentUser = user;
      sessionStorage.setItem(SESSION_KEY, user.username);
      window.location.href = homeForRole(user);
      return;
    }
    const user = data.users.find((entry) => entry.username.toLowerCase() === username.toLowerCase() && entry.password === String(values.password));
    if (!user) {
      error.textContent = 'Username or password is incorrect.';
      return;
    }
    currentUser = user;
    sessionStorage.setItem(SESSION_KEY, user.username);
    window.location.href = homeForRole(user);
  } else if (form.id === 'patientForm') {
    event.preventDefault();
    savePatient(form);
  }
});

const medicineForm = document.getElementById('medicineForm');
if (medicineForm) {
  medicineForm.elements.namedItem('frequency').addEventListener('change', updateDoseTimeFields);
  updateDoseTimeFields();
  medicineForm.addEventListener('submit', (event) => {
    event.preventDefault();
    saveMedicine(medicineForm);
  });
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    closeModals();
    document.getElementById('sidebar')?.classList.remove('open');
  }
});

initializePage();