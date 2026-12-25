describe('07 — Accessible Workspace Settings Tabs (cy.getByRole + cy.press)', () => {
  beforeEach(() => {
    cy.loginWorkerSession('qa');
    cy.resetWorkerTenant();
    cy.visit('/');
    cy.getByRole('button', { name: 'Settings' }).click();
  });

  it('navigates settings tabs with real ArrowRight keyboard events via cy.press()', () => {
    cy.getByRole('tab', { name: 'General' })
      .click()
      .should('be.focused')
      .and('have.attr', 'aria-selected', 'true');

    cy.press(Cypress.Keyboard.Keys.RIGHT);
    cy.getByRole('tab', { name: 'Webhooks' })
      .should('be.focused')
      .and('have.attr', 'aria-selected', 'true');
    cy.get('[data-testid="webhooks-copy"]').should('be.visible');

    cy.press(Cypress.Keyboard.Keys.RIGHT);
    cy.getByRole('tab', { name: 'Security' })
      .should('be.focused')
      .and('have.attr', 'aria-selected', 'true');
    cy.get('[data-testid="security-copy"]').should('be.visible');
  });

  it('persists workspace timezone changes inside the current worker tenant', () => {
    cy.get('#timezone-select').select('UTC');
    cy.getByRole('button', { name: 'Save Settings' }).click();
    cy.get('#settings-saved-msg').should('have.text', 'Saved (UTC)');

    cy.request('/api/me').its('body.settings.timezone').should('eq', 'UTC');
  });

  it('wraps keyboard focus back from Security to General on ArrowRight', () => {
    cy.getByRole('tab', { name: 'Security' }).click().should('be.focused');
    cy.press(Cypress.Keyboard.Keys.RIGHT);
    cy.getByRole('tab', { name: 'General' })
      .should('be.focused')
      .and('have.attr', 'aria-selected', 'true');
  });
});
