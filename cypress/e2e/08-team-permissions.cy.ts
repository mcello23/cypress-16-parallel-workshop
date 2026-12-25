describe('08 — Role Guardrails & Viewer Permissions', () => {
  it('hides order creation and locks approval controls for viewer accounts', () => {
    cy.loginWorkerSession('viewer');
    cy.resetWorkerTenant();
    cy.visit('/');

    cy.get('[data-testid="tenant-role-label"]').should('have.text', 'viewer');
    cy.get('#create-order-card').should('not.be.visible');
    cy.get('button[data-approve]').should('not.exist');
  });

  it('rejects direct POST /api/orders calls from viewer sessions with HTTP 403', () => {
    cy.loginWorkerSession('viewer');
    cy.request({
      method: 'POST',
      url: '/api/orders',
      body: { customer: 'Unauthorized Write', item: 'Bypass Attempt', amount: 999 },
      failOnStatusCode: false,
    })
      .its('status')
      .should('eq', 403);
  });

  it('restores lead permissions cleanly when switching back to the qa worker session', () => {
    cy.loginWorkerSession('qa');
    cy.visit('/');

    cy.get('[data-testid="tenant-role-label"]').should('have.text', 'lead');
    cy.get('#create-order-card').should('be.visible');
  });
});
