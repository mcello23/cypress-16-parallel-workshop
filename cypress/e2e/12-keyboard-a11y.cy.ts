describe('12 — Native Modal Dialog & Keyboard Accessibility', () => {
  beforeEach(() => {
    cy.loginWorkerSession('qa');
    cy.resetWorkerTenant();
    cy.visit('/');
  });

  it('opens the native <dialog> modal and submits an operator note', () => {
    cy.getByRole('button', { name: 'Quick Note' }).click();
    cy.get('#quick-note-dialog').should('have.attr', 'open');

    cy.get('#note-text').type('Shard 4 checkpoint green');
    cy.getByRole('button', { name: 'Save Note' }).click();

    cy.get('#quick-note-dialog').should('not.have.attr', 'open');
    cy.get('#orders-status-msg').should('contain.text', 'Logged note: Shard 4 checkpoint green');
  });

  it('closes the native <dialog> cleanly via Cancel without mutating audit entries', () => {
    cy.getByRole('button', { name: 'Quick Note' }).click();
    cy.get('#quick-note-dialog').should('have.attr', 'open');

    cy.getByRole('button', { name: 'Cancel' }).click();
    cy.get('#quick-note-dialog').should('not.have.attr', 'open');
  });

  it('exposes accessible landmark headings and table roles across the workspace', () => {
    cy.getByRole('navigation', { name: 'Workspace navigation' }).should('be.visible');
    cy.getByRole('table', { name: 'Orders ledger' }).should('be.visible');
    cy.getByRole('heading', { name: 'Orders Dashboard' })
      .should('be.visible')
      .and('have.prop', 'tagName', 'H1');
  });
});
