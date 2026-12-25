import { workerAccount } from '../support/e2e';

describe('01 — Worker-Scoped cy.session() Authentication', () => {
  it('establishes and restores an honest worker-scoped session via /api/me', () => {
    const expectedTenant = workerAccount('qa');
    cy.loginWorkerSession('qa');
    cy.visit('/');

    cy.get('[data-testid="active-tenant"]').should('have.text', expectedTenant);
    cy.getByRole('heading', { name: 'Orders Dashboard' }).should('be.visible');
  });

  it('exposes public config via Cypress.expose() and keeps secrets in cy.env()', () => {
    expect(Cypress.expose('appName')).to.eq('OpsLedger');
    expect(Cypress.expose('apiBase')).to.eq('http://127.0.0.1:4310/api');

    cy.env(['auditSigningSecret']).then(({ auditSigningSecret }) => {
      expect(auditSigningSecret).to.be.a('string').and.have.length.greaterThan(10);
    });
  });

  it('clears the server session on Sign Out and returns to the login form', () => {
    cy.loginWorkerSession('qa');
    cy.visit('/');

    cy.getByRole('button', { name: 'Sign Out' }).click();
    cy.getByRole('heading', { name: 'Sign in to OpsLedger' }).should('be.visible');
    cy.request({ url: '/api/me', failOnStatusCode: false }).its('status').should('eq', 401);
  });
});
