describe('09 — Audit Ledger Pagination & HMAC Verification (Heavier 5-Test Spec)', () => {
  beforeEach(() => {
    cy.loginWorkerSession('qa');
    cy.resetWorkerTenant();
    cy.visit('/');
    cy.getByRole('button', { name: 'Audit Ledger' }).click();
  });

  it('renders page 1 of the worker audit ledger with 4 initial entries', () => {
    cy.get('[data-testid="audit-list"] li').should('have.length', 4);
    cy.get('[data-testid="audit-list"]').should('contain.text', 'SEED_LEDGER');
  });

  it('paginates to page 2 and displays remaining baseline audit records', () => {
    cy.get('#audit-page-2').click().should('have.attr', 'aria-pressed', 'true');
    cy.get('[data-testid="audit-list"] li').should('have.length', 2);
    cy.get('[data-testid="audit-list"]').should('contain.text', 'FLAG_OVERDUE');
  });

  it('filters audit records by action keyword across pages', () => {
    cy.getByRole('searchbox', { name: 'Filter audit action' }).clear().type('APPROVE_ORDER');
    cy.get('[data-testid="audit-list"] li').should('have.length', 2);
    cy.get('[data-testid="audit-list"]').should('contain.text', 'Ada Lovelace');
  });

  it('verifies the ledger HMAC signature in UI and via cy.env() secret', () => {
    cy.getByRole('button', { name: 'Verify HMAC Signature' }).click();
    cy.get('[data-testid="hmac-status"]').should('contain.text', 'Verified (');

    cy.env(['auditSigningSecret']).then(({ auditSigningSecret }) => {
      cy.request({
        url: '/api/audit/verify',
        headers: { 'x-audit-secret': String(auditSigningSecret) },
      }).then((res) => {
        expect(res.status).to.eq(200);
        expect(res.body.ok).to.eq(true);
      });
    });
  });

  it('appends new order mutations to the top of the worker audit trail', () => {
    cy.getByRole('button', { name: 'Orders' }).click();
    cy.get('#new-customer').type('Leslie Lamport');
    cy.get('#new-item').type('Paxos Consensus Engine');
    cy.getByRole('button', { name: 'Create Order' }).click();
    cy.get('[data-testid="total-orders-count"]').should('have.text', '5');

    cy.getByRole('button', { name: 'Audit Ledger' }).click();
    cy.get('[data-testid="audit-list"] li').first().should('contain.text', 'Leslie Lamport');
  });
});
