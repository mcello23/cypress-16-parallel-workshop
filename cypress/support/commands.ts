import { workerAccount } from './e2e';

declare global {
  namespace Cypress {
    interface Chainable {
      /**
       * Authenticates the current Cypress worker against its isolated tenant bucket
       * (`qa-w0@demo.local`, `qa-w1@demo.local`, or `qa-serial@demo.local`) and
       * validates the session cookie against `/api/me` on restore.
       */
      loginWorkerSession(rolePrefix?: 'qa' | 'viewer'): Chainable<string>;
      /**
       * Resets ONLY the current worker's tenant state on OpsLedger so specs stay
       * deterministic without colliding with sibling parallel workers.
       */
      resetWorkerTenant(): Chainable<void>;
    }
  }
}

Cypress.Commands.add('loginWorkerSession', (rolePrefix: 'qa' | 'viewer' = 'qa') => {
  const email = workerAccount(rolePrefix);

  cy.session(
    ['opsledger-worker-session', email],
    () => {
      cy.request('POST', '/api/login', {
        email,
        password: 'cypress16-parallel',
      })
        .its('status')
        .should('eq', 200);
    },
    {
      validate() {
        cy.request({ url: '/api/me', failOnStatusCode: false })
          .its('status')
          .should('eq', 200);
      },
    }
  );

  return cy.wrap(email, { log: false });
});

Cypress.Commands.add('resetWorkerTenant', () => {
  cy.request('POST', '/api/tenant/reset').its('status').should('eq', 200);
});
