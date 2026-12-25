describe('04 — Bulk Orders Processing (Heavier 5-Test Spec)', () => {
  beforeEach(() => {
    cy.loginWorkerSession('qa');
    cy.resetWorkerTenant();
    cy.visit('/');
  });

  it('imports 3 batch orders and updates total count from 4 to 7', () => {
    cy.intercept('POST', '/api/orders/bulk').as('bulkImport');
    cy.getByRole('button', { name: 'Import 3 Batch Orders' }).click();
    cy.wait('@bulkImport').its('response.statusCode').should('eq', 201);

    cy.get('[data-testid="total-orders-count"]').should('have.text', '7');
    cy.get('[data-testid="order-row"]').should('have.length', 7);
  });

  it('includes Radia Perlman, Barbara Liskov, and Shafi Goldwasser after import', () => {
    cy.getByRole('button', { name: 'Import 3 Batch Orders' }).click();
    cy.contains('[data-testid="order-customer"]', 'Radia Perlman').should('be.visible');
    cy.contains('[data-testid="order-customer"]', 'Barbara Liskov').should('be.visible');
    cy.contains('[data-testid="order-customer"]', 'Shafi Goldwasser').should('be.visible');
  });

  it('adds $12,600 of approved batch value to the baseline $11,250 sum', () => {
    cy.getByRole('button', { name: 'Import 3 Batch Orders' }).click();
    cy.get('[data-testid="approved-ledger-sum"]').should('have.text', '$23,850');
  });

  it('filters imported batch orders by item keyword', () => {
    cy.getByRole('button', { name: 'Import 3 Batch Orders' }).click();
    cy.getByRole('searchbox', { name: 'Search orders' }).clear().type('Zero-Knowledge');
    cy.get('[data-testid="order-row"]').should('have.length', 1);
    cy.get('[data-testid="order-customer"]').should('have.text', 'Shafi Goldwasser');
  });

  it('resets the tenant ledger back to the 4 baseline rows cleanly', () => {
    cy.getByRole('button', { name: 'Import 3 Batch Orders' }).click();
    cy.get('[data-testid="total-orders-count"]').should('have.text', '7');

    cy.getByRole('button', { name: 'Reset Tenant Ledger' }).click();
    cy.get('[data-testid="total-orders-count"]').should('have.text', '4');
  });
});
