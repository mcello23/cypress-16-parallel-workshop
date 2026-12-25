describe('10 — Overdue SLA Alert Acknowledgement', () => {
  beforeEach(() => {
    cy.loginWorkerSession('qa');
    cy.resetWorkerTenant();
    cy.visit('/');
  });

  it('displays the SLA overdue banner for ORD-1004 on a fresh tenant', () => {
    cy.getByRole('region', { name: 'SLA overdue alert' })
      .should('be.visible')
      .and('contain.text', 'ORD-1004');
  });

  it('hides the SLA banner immediately when acknowledged and persists across reload', () => {
    cy.intercept('POST', '/api/sla/ack').as('ackSla');
    cy.getByRole('button', { name: 'Acknowledge SLA' }).click();
    cy.wait('@ackSla').its('response.statusCode').should('eq', 200);

    cy.get('#sla-banner').should('not.be.visible');
    cy.reload();
    cy.get('#sla-banner').should('not.be.visible');
  });

  it('restores the SLA alert after resetting the worker tenant', () => {
    cy.getByRole('button', { name: 'Acknowledge SLA' }).click();
    cy.get('#sla-banner').should('not.be.visible');

    cy.getByRole('button', { name: 'Reset Tenant Ledger' }).click();
    cy.get('#sla-banner').should('be.visible');
  });
});
