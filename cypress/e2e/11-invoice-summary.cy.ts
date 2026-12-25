describe('11 — Quarterly Invoice Rollup & Currency Totals', () => {
  beforeEach(() => {
    cy.loginWorkerSession('qa');
    cy.resetWorkerTenant();
    cy.visit('/');
  });

  it('computes Q4, Q3, and net collectible totals from baseline tenant orders', () => {
    cy.getByRole('button', { name: 'Invoices' }).click();

    cy.get('[data-testid="q4-total"]').should('contain.text', '$14,450').and('contain.text', '3 orders');
    cy.get('[data-testid="q3-total"]').should('contain.text', '$5,150').and('contain.text', '1 orders');
    cy.get('[data-testid="net-collectible"]').should('contain.text', '$19,600');
  });

  it('reflects newly created Q4 orders inside the invoice rollup', () => {
    cy.get('#new-customer').type('Tim Berners-Lee');
    cy.get('#new-item').type('Hypertext Gateway');
    cy.get('#new-amount').clear().type('3400');
    cy.getByRole('button', { name: 'Create Order' }).click();
    cy.get('[data-testid="total-orders-count"]').should('have.text', '5');

    cy.getByRole('button', { name: 'Invoices' }).click();
    cy.get('[data-testid="q4-total"]').should('contain.text', '$17,850').and('contain.text', '4 orders');
    cy.get('[data-testid="net-collectible"]').should('contain.text', '$23,000');
  });

  it('returns matching JSON totals from GET /api/invoices/summary', () => {
    cy.request('/api/invoices/summary').then((res) => {
      expect(res.status).to.eq(200);
      expect(res.body.grandTotal).to.eq(19600);
      expect(res.body.q4Count).to.eq(3);
    });
  });
});
