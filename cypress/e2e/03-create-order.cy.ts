describe('03 — Order Creation & Approval Workflow', () => {
  beforeEach(() => {
    cy.loginWorkerSession('qa');
    cy.resetWorkerTenant();
    cy.visit('/');
  });

  it('creates a uniquely named order inside the current worker tenant', () => {
    const orderCustomer = `Donald Knuth W${Cypress.config('workerIndex') ?? 'S'}`;
    cy.intercept('POST', '/api/orders').as('createOrder');

    cy.get('#new-customer').type(orderCustomer);
    cy.get('#new-item').type('TeX Typesetting Cluster');
    cy.get('#new-amount').clear().type('2750');
    cy.getByRole('button', { name: 'Create Order' }).click();

    cy.wait('@createOrder').its('response.statusCode').should('eq', 201);
    cy.get('[data-testid="total-orders-count"]').should('have.text', '5');
    cy.contains('[data-testid="order-customer"]', orderCustomer).should('be.visible');
  });

  it('approves a pending order and updates the approved ledger total', () => {
    cy.get('[data-testid="approved-ledger-sum"]').should('have.text', '$11,250');
    cy.intercept('POST', '/api/orders/ORD-1002/approve').as('approveOrder');

    cy.contains('[data-testid="order-row"]', 'ORD-1002')
      .find('button[data-approve="ORD-1002"]')
      .click();

    cy.wait('@approveOrder').its('response.statusCode').should('eq', 200);
    cy.get('[data-testid="approved-ledger-sum"]').should('have.text', '$14,450');
  });

  it('announces approval status in the live polite status region', () => {
    cy.contains('[data-testid="order-row"]', 'ORD-1004')
      .find('button[data-approve="ORD-1004"]')
      .click();

    cy.get('#orders-status-msg').should('contain.text', 'Approved ORD-1004');
  });
});
