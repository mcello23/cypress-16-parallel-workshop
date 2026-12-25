import { workerAccount } from '../support/e2e';

describe('06 — Multi-Worker Tenant & Node Process Isolation', () => {
  beforeEach(() => {
    cy.loginWorkerSession('qa');
    cy.resetWorkerTenant();
    cy.visit('/');
  });

  it('matches Cypress.config("workerIndex") against setupNodeEvents config.workerIndex and CYPRESS_WORKER_INDEX', () => {
    const browserIdx = Cypress.config('workerIndex');

    cy.task<{
      configWorkerIndex: number | null;
      envWorkerIndex: string | null;
      pid: number;
    }>('getNodeWorkerInfo').then((nodeInfo) => {
      expect(nodeInfo.configWorkerIndex).to.eq(browserIdx);
      if (browserIdx === null) {
        expect(nodeInfo.envWorkerIndex).to.eq(null);
      } else {
        expect(nodeInfo.envWorkerIndex).to.eq(String(browserIdx));
      }
      expect(nodeInfo.pid).to.be.a('number').and.be.greaterThan(0);
    });
  });

  it('mutates the worker tenant ledger without affecting any sibling worker bucket', () => {
    const marker = `Isolated-Tenant-${workerAccount('qa')}`;
    cy.get('#new-customer').type(marker);
    cy.get('#new-item').type('Dedicated Worker Partition');
    cy.getByRole('button', { name: 'Create Order' }).click();

    cy.get('[data-testid="total-orders-count"]').should('have.text', '5');
    cy.request('/api/orders').then((res) => {
      expect(res.body.tenant).to.eq(workerAccount('qa'));
      expect(res.body.totalCount).to.eq(5);
    });
  });

  it('resets the worker tenant deterministically back to 4 rows', () => {
    cy.resetWorkerTenant();
    cy.request('/api/orders').its('body.totalCount').should('eq', 4);
  });
});
