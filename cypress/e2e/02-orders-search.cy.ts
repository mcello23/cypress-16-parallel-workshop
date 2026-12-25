describe('02 — Orders Search & Status Filtering', () => {
  beforeEach(() => {
    cy.loginWorkerSession('qa');
    cy.resetWorkerTenant();
    cy.visit('/');
  });

  it('filters orders by customer name and updates the visible ledger rows', () => {
    cy.intercept('GET', '/api/orders*').as('getOrders');
    cy.getByRole('searchbox', { name: 'Search orders' }).clear().type('Ada Lovelace');
    cy.wait('@getOrders').its('response.statusCode').should('eq', 200);

    cy.get('[data-testid="order-row"]').should('have.length', 1);
    cy.get('[data-testid="order-customer"]').first().should('have.text', 'Ada Lovelace');
  });

  it('filters orders by Pending status', () => {
    cy.intercept('GET', '/api/orders*').as('filterStatus');
    cy.get('#status-filter').select('Pending');
    cy.wait('@filterStatus');

    cy.get('[data-testid="order-row"]').should('have.length', 1);
    cy.get('[data-testid="order-customer"]').first().should('have.text', 'Grace Hopper');
  });

  it('resets search and status filters back to all 4 baseline orders', () => {
    cy.get('#status-filter').select('Overdue');
    cy.get('[data-testid="order-row"]').should('have.length', 1);

    cy.getByRole('button', { name: 'Reset Filters' }).click();
    cy.get('[data-testid="order-row"]').should('have.length', 4);
  });
});
