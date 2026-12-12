// Expenses contracts. Amounts are dollars (stored as integer cents)
const { ref, response, idParameter, bodyParameter, errors, bodyErrors } = require('./common');
const trip = [idParameter('tripId')];
const expense = [idParameter('id')];
const expenseErrors = {
  ...errors,
  400: response('Invalid ID, request fields, trip members, or split amounts', 'ExpenseError')
};

module.exports = {
  '/trips/{tripId}/expenses': {
    get: {
      tags: ['Expenses'], summary: 'List trip expenses, newest first', parameters: trip,
      description: 'The signed-in user must be in the trip memberIds list.',
      responses: { ...expenseErrors, 200: { description: 'Expenses returned', schema: { type: 'array', items: ref('Expense') } } }
    },
    post: {
      tags: ['Expenses'], summary: 'Log an expense', parameters: [...trip, bodyParameter('ExpenseInput')],
      description: 'The signed-in user, payer and split participants must be trip members.',
      responses: { ...expenseErrors, ...bodyErrors, 201: response('Expense created', 'Expense') }
    }
  },
  '/trips/{tripId}/settlement': {
    get: {
      tags: ['Expenses'], summary: 'Calculate balances and who pays whom', parameters: trip,
      description: 'Trip members only. All amounts are in dollars. Positive balances are owed money; negative balances owe money.',
      responses: { ...expenseErrors, 200: response('Balances and suggested payments', 'Settlement') }
    }
  },
  '/expenses/{id}': {
    get: {
      tags: ['Expenses'], summary: 'Get one expense', parameters: expense,
      responses: { ...expenseErrors, 200: response('Expense returned', 'Expense') }
    },
    put: {
      tags: ['Expenses'], summary: 'Replace an expense', parameters: [...expense, bodyParameter('ExpenseInput')],
      description: 'Trip members only. Send all required expense fields.',
      responses: { ...expenseErrors, ...bodyErrors, 200: response('Expense updated', 'Expense') }
    },
    delete: {
      tags: ['Expenses'], summary: 'Delete an expense', parameters: expense,
      description: 'Trip members only. Returns a JSON message with status 200.',
      responses: { ...expenseErrors, ...bodyErrors, 200: response('Expense deleted', 'Message') }
    }
  }
};
