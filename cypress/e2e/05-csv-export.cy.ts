import { workerAccount, workerDownloadPath } from '../support/e2e';

describe('05 — Worker-Isolated CSV Export Downloads', () => {
  beforeEach(() => {
    cy.loginWorkerSession('qa');
    cy.resetWorkerTenant();
    cy.visit('/');
  });

  it('downloads orders-export.csv into the worker-scoped downloadsFolder', () => {
    cy.get('#export-csv-link').click();

    const csvPath = workerDownloadPath('orders-export.csv');
    cy.readFile(csvPath, { timeout: 6000 })
      .should('contain', 'id,customer,item,amount,status,tenant')
      .and('contain', 'Ada Lovelace')
      .and('contain', workerAccount('qa'));
  });

  it('routes downloads to a worker-<n> subfolder whenever --workers 2+ is active', () => {
    const idx = Cypress.config('workerIndex');
    const downloadsDir = Cypress.config('downloadsFolder');

    if (idx !== null && idx !== undefined) {
      expect(downloadsDir).to.match(new RegExp(`worker-${idx}$`));
    } else {
      expect(downloadsDir).to.match(/downloads$/);
    }
  });

  it('includes newly created worker orders inside subsequent CSV exports', () => {
    cy.get('#new-customer').type('Edsger Dijkstra');
    cy.get('#new-item').type('Shortest Path Router');
    cy.getByRole('button', { name: 'Create Order' }).click();
    cy.get('[data-testid="total-orders-count"]').should('have.text', '5');

    cy.get('#export-csv-link').click();
    cy.readFile(workerDownloadPath('orders-export.csv')).should('contain', 'Edsger Dijkstra');
  });
});
