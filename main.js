// --- State Management ---
const AppState = {
    incomes: JSON.parse(localStorage.getItem('incomes')) || [],
    expenses: JSON.parse(localStorage.getItem('expenses')) || [],
    employees: JSON.parse(localStorage.getItem('employees')) || [],
    isEditing: null, // Stores { type: 'income'|'expense', id: number }

    save() {
        localStorage.setItem('incomes', JSON.stringify(this.incomes));
        localStorage.setItem('expenses', JSON.stringify(this.expenses));
        localStorage.setItem('employees', JSON.stringify(this.employees));
        updateDashboard();
    },

    // --- GENERIC CRUD ---
    add(type, item) {
        this[type].push({ ...item, id: Date.now() });
        this.save();
    },

    update(type, id, updatedFields) {
        const index = this[type].findIndex(x => x.id === id);
        if (index !== -1) {
            this[type][index] = { ...this[type][index], ...updatedFields };
            this.save();
        }
    },

    delete(type, id) {
        if (!confirm('Are you sure you want to delete this entry?')) return;
        this[type] = this[type].filter(x => x.id !== id);

        // Special Case: If deleting an Employee, maybe warn about linked salaries? 
        // For simplicity, we keep the history but the link might break visually if we rely on name lookup.
        // We will store name snapshot in salary to be safe.

        this.save();
        refreshCurrentView();
    },

    getById(type, id) {
        return this[type].find(x => x.id === id);
    },

    // --- GETTERS ---
    get totalIncome() {
        return this.incomes.reduce((acc, curr) => acc + curr.amount, 0);
    },

    get totalExpenses() {
        return this.expenses.reduce((acc, curr) => acc + curr.amount, 0);
    },

    get netProfit() {
        return this.totalIncome - this.totalExpenses;
    }
};

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    // Set current date
    const dateEl = document.getElementById('currentDate');
    if (dateEl) {
        dateEl.textContent = new Date().toLocaleDateString('en-US', {
            weekday: 'short', year: 'numeric', month: 'short', day: 'numeric'
        });
    }

    // Default dates
    resetFormDates();

    // View Switching
    window.switchView = (viewName) => {
        document.querySelectorAll('.sidebar nav li').forEach(li => {
            li.classList.toggle('active', li.dataset.view === viewName);
        });

        document.querySelectorAll('.view').forEach(section => {
            if (section.id === viewName) {
                section.classList.remove('hidden');
                section.classList.add('active');
            } else {
                section.classList.add('hidden');
                section.classList.remove('active');
            }
        });

        // specific view inits
        if (viewName === 'income') renderIncomeList();
        if (viewName === 'expenses') renderExpensesTable();
        if (viewName === 'employees') renderEmployeeList();
        if (viewName === 'salaries') {
            populateEmployeeSelect();
            renderSalaryList();
        }
        if (viewName === 'dashboard') updateDashboard();
    };

    initChart();
    updateDashboard();
    setupForms();
});

function refreshCurrentView() {
    // Simply re-call the render function for the active view
    const activeView = document.querySelector('.view.active');
    if (activeView) {
        const id = activeView.id;
        if (id === 'income') renderIncomeList();
        if (id === 'expenses') renderExpensesTable();
        if (id === 'employees') renderEmployeeList();
        if (id === 'salaries') renderSalaryList();
        if (id === 'dashboard') updateDashboard();
    }
}

function resetFormDates() {
    const today = new Date().toISOString().split('T')[0];
    ['incDate', 'salDate', 'expDate'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = today;
    });
}

// --- Forms Logic ---
function setupForms() {
    // 1. Employee Form
    document.getElementById('employeeForm').addEventListener('submit', (e) => {
        e.preventDefault();
        AppState.add('employees', {
            name: document.getElementById('empName').value,
            role: document.getElementById('empRole').value,
            joined: new Date().toISOString()
        });
        e.target.reset();
        alert('Employee Added');
        renderEmployeeList();
    });

    // 2. Income Form (Add/Edit)
    document.getElementById('incomeForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const idStr = document.getElementById('incId').value;
        const data = {
            desc: document.getElementById('incSource').value,
            amount: parseFloat(document.getElementById('incAmount').value),
            date: document.getElementById('incDate').value
        };

        if (idStr) { // UPDATE
            AppState.update('incomes', parseInt(idStr), data);
            alert('Income Updated');
        } else { // CREATE
            AppState.add('incomes', data);
            alert('Income Recorded');
        }
        resetForm('income');
        renderIncomeList();
    });

    // 3. Salary Form (Linked)
    document.getElementById('salaryForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const empId = parseInt(document.getElementById('salEmployee').value);
        const gross = parseFloat(document.getElementById('salAmount').value);
        const ded = parseFloat(document.getElementById('salDeduction').value) || 0;
        const date = document.getElementById('salDate').value;

        const employee = AppState.getById('employees', empId);
        if (!employee) return alert('Please select an employee');

        // Salary is complex: It creates an EXPENSE entry but carries metadata about the employee
        const netPay = gross - ded;

        // Visual desc varies
        const desc = `Salary: ${employee.name} (Gross: $${gross}, Ded: $${ded})`;

        AppState.add('expenses', {
            desc: desc,
            amount: netPay, // We track only the CASH OUTFLOW as expense? Or Gross? 
            // Usually Net Pay is the cash movement, Deductions are retained or tax. 
            // For this simple app, "Expenses" = Money leaving factory. So Net Pay.
            gross: gross,
            deduction: ded,
            date: date,
            category: 'Salary',
            employeeId: empId
        });

        e.target.reset();
        resetFormDates();
        alert('Salary Paid & Recorded');
        renderSalaryList();
    });

    // 4. Expense Form (Add/Edit)
    document.getElementById('expenseForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const idStr = document.getElementById('expId').value;
        const data = {
            desc: document.getElementById('expDesc').value,
            amount: parseFloat(document.getElementById('expAmount').value),
            date: document.getElementById('expDate').value,
            category: 'General'
        };

        if (idStr) {
            AppState.update('expenses', parseInt(idStr), data);
            alert('Expense Updated');
        } else {
            AppState.add('expenses', data);
            alert('Expense Added');
        }
        resetForm('expense');
        renderExpensesTable();
    });
}

// --- UI Helpers ---

// Edit Triggers
window.editIncome = (id) => {
    const item = AppState.getById('incomes', id);
    if (!item) return;

    document.getElementById('incId').value = item.id;
    document.getElementById('incSource').value = item.desc;
    document.getElementById('incAmount').value = item.amount;
    document.getElementById('incDate').value = item.date;

    document.getElementById('incSubmitBtn').textContent = 'Update Income';
    document.getElementById('incCancelBtn').classList.remove('hidden');

    // Scroll to top
    document.querySelector('.main-content').scrollTop = 0;
};

window.editExpense = (id) => {
    const item = AppState.getById('expenses', id);
    if (!item) return;

    document.getElementById('expId').value = item.id;
    document.getElementById('expDesc').value = item.desc;
    document.getElementById('expAmount').value = item.amount;
    document.getElementById('expDate').value = item.date;

    document.getElementById('expSubmitBtn').textContent = 'Update Expense';
    document.getElementById('expCancelBtn').classList.remove('hidden');

    document.querySelector('.main-content').scrollTop = 0;
};

// Reset Forms
window.resetForm = (type) => {
    resetFormDates();
    if (type === 'income') {
        document.getElementById('incomeForm').reset();
        document.getElementById('incId').value = '';
        document.getElementById('incSubmitBtn').textContent = 'Add Income';
        document.getElementById('incCancelBtn').classList.add('hidden');
    }
    if (type === 'expense') {
        document.getElementById('expenseForm').reset();
        document.getElementById('expId').value = '';
        document.getElementById('expSubmitBtn').textContent = 'Add Expense';
        document.getElementById('expCancelBtn').classList.add('hidden');
    }
    resetFormDates(); // Re-apply default date
};

// Delete Triggers
window.deleteItem = (type, id) => AppState.delete(type, id);

// --- Renderers ---

function formatCurrency(num) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(num);
}

function renderIncomeList() {
    const list = document.getElementById('incomeList');
    list.innerHTML = AppState.incomes.slice().reverse().map(item => `
        <li>
            <div class="info">
                <strong>${item.desc}</strong>
                <div class="entry-meta">${item.date}</div>
            </div>
            <div class="amount" style="color: var(--success)">+${formatCurrency(item.amount)}</div>
            <div class="actions">
                <button onclick="editIncome(${item.id})" class="btn-icon btn-edit" title="Edit">✏️</button>
                <button onclick="deleteItem('incomes', ${item.id})" class="btn-icon btn-delete" title="Delete">🗑️</button>
            </div>
        </li>
    `).join('');
}

function renderExpensesTable() {
    const tbody = document.getElementById('expensesTableBody');
    tbody.innerHTML = AppState.expenses.slice().reverse().map(item => `
        <tr>
            <td>${item.date}</td>
            <td>${item.desc}</td>
            <td><span style="
                background: ${item.category === 'Salary' ? '#E9D8FD' : '#EDF2F7'}; 
                color: ${item.category === 'Salary' ? '#6B46C1' : '#4A5568'};
                padding: 2px 8px; border-radius: 4px; font-size: 0.8rem;">
                ${item.category || 'General'}
            </span></td>
            <td class="text-right">${formatCurrency(item.amount)}</td>
            <td class="text-right">
                ${item.category !== 'Salary' ?
            `<button onclick="editExpense(${item.id})" class="btn-icon btn-edit">✏️</button>` : ''}
                <button onclick="deleteItem('expenses', ${item.id})" class="btn-icon btn-delete">🗑️</button>
            </td>
        </tr>
    `).join('');
}

function renderSalaryList() {
    const list = document.getElementById('salaryList');
    // Filter expenses for Salaries
    const salaries = AppState.expenses.filter(e => e.category === 'Salary');

    list.innerHTML = salaries.slice().reverse().map(item => `
        <li>
            <div class="info">
                <strong>${item.desc}</strong>
                <div class="entry-meta">${item.date}</div>
            </div>
            <div class="amount" style="color: var(--text-muted)">-${formatCurrency(item.amount)}</div>
            <div class="actions">
                <button onclick="deleteItem('expenses', ${item.id})" class="btn-icon btn-delete" title="Delete">🗑️</button>
            </div>
        </li>
    `).join('');
}

// Employee Logic
function renderEmployeeList() {
    const list = document.getElementById('employeeList');
    list.innerHTML = AppState.employees.map(emp => `
        <li>
            <div class="info">
                <strong>${emp.name}</strong>
                <div class="entry-meta">${emp.role}</div>
            </div>
            <div class="actions">
                <button onclick="viewProfile(${emp.id})" class="btn-secondary">View Profile</button>
                <button onclick="deleteItem('employees', ${emp.id})" class="btn-icon btn-delete">🗑️</button>
            </div>
        </li>
    `).join('');
}

window.viewProfile = (id) => {
    const emp = AppState.getById('employees', id);
    if (!emp) return;

    // Filter Salaries
    const history = AppState.expenses.filter(x => x.employeeId === id);
    const totalEarned = history.reduce((acc, curr) => acc + (curr.gross || curr.amount), 0);
    const totalDeducted = history.reduce((acc, curr) => acc + (curr.deduction || 0), 0);

    // Populate UI
    document.getElementById('profileName').textContent = emp.name;
    document.getElementById('profileRole').textContent = emp.role;
    document.getElementById('profileEarned').textContent = formatCurrency(totalEarned);
    document.getElementById('profileDeducted').textContent = formatCurrency(totalDeducted);

    const histList = document.getElementById('profileHistoryList');
    histList.innerHTML = history.slice().reverse().map(h => `
        <li>
            <div class="info">
                <strong>${h.date}</strong>
                <div class="entry-meta">Gross: ${formatCurrency(h.gross || h.amount)} | Ded: ${formatCurrency(h.deduction || 0)}</div>
            </div>
            <div class="amount">${formatCurrency(h.amount)} (Net)</div>
        </li>
    `).join('');

    document.getElementById('employeeProfileDetail').classList.remove('hidden');
    // Hide main list to focus
    document.getElementById('employeeList').parentElement.classList.add('hidden');
    document.getElementById('employeeForm').parentElement.classList.add('hidden');
};

window.closeProfile = () => {
    document.getElementById('employeeProfileDetail').classList.add('hidden');
    document.getElementById('employeeList').parentElement.classList.remove('hidden');
    document.getElementById('employeeForm').parentElement.classList.remove('hidden');
};

function populateEmployeeSelect() {
    const select = document.getElementById('salEmployee');
    select.innerHTML = '<option value="">-- Choose Employee --</option>';
    AppState.employees.forEach(emp => {
        const option = document.createElement('option');
        option.value = emp.id;
        option.textContent = `${emp.name} (${emp.role})`;
        select.appendChild(option);
    });
}

// --- Dashboard ---
let myChart;

function initChart() {
    const ctx = document.getElementById('mainChart').getContext('2d');
    myChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['Income', 'Expenses', 'Net Profit'],
            datasets: [{
                label: 'Financials ($)',
                data: [0, 0, 0],
                backgroundColor: ['#6B46C1', '#F56565', '#48BB78'],
                borderRadius: 8,
                barThickness: 50
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                y: { beginAtZero: true, grid: { display: false } },
                x: { grid: { display: false } }
            }
        }
    });
}

function updateDashboard() {
    document.getElementById('kpiIncome').textContent = formatCurrency(AppState.totalIncome);
    document.getElementById('kpiExpenses').textContent = formatCurrency(AppState.totalExpenses);

    const profit = AppState.netProfit;
    const profitEl = document.getElementById('kpiProfit');
    profitEl.textContent = formatCurrency(profit);
    profitEl.style.color = profit >= 0 ? '#48BB78' : '#F56565';

    if (myChart) {
        myChart.data.datasets[0].data = [AppState.totalIncome, AppState.totalExpenses, profit];
        myChart.update();
    }
}
