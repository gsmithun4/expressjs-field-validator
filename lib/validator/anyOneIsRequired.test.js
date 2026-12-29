const { param, validateBody } = require('../queryBuilder/queryBuilder');

describe('anyOneIsRequired', () => {
  const validate = (body, field, builder = validateBody()) => {
    const next = jest.fn();
    const res = { status: jest.fn().mockReturnThis(), send: jest.fn() };
    builder.isToBeRejected().addParams([field])({ body }, res, next);
    return { next, res };
  };

  const contact = () => param('contact').isObject()
    .anyOneIsRequired(['email', 'phone', ['firstName', 'lastName']]);

  test.each([
    { email: 'a@example.org', phone: null },
    { phone: 0 },
    { phone: false },
    { firstName: 'Jane', lastName: 'Doe' },
    { email: 'a@example.org', firstName: 'Jane' },
  ])('accepts a single key or a complete group %p', value => {
    const { next, res } = validate({ contact: value }, contact());
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.send).not.toHaveBeenCalled();
  });

  test.each([
    undefined, null, {}, { email: '', phone: null, firstName: undefined },
    { firstName: 'Jane', lastName: '' }, Object.create({ phone: '123' }),
  ])('rejects missing, empty or incomplete alternatives %p', value => {
    const { next, res } = validate({ contact: value }, contact());
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(422);
    expect(res.send).toHaveBeenCalledWith({
      error: [{ location: 'body.contact', param: 'contact', message: 'Invalid Field Error' }],
    });
  });

  test('supports flat lists, custom messages and debug detail', () => {
    const field = param('contact').isObject().anyOneIsRequired(['email', 'phone'])
      .sendErrorMessage('Contact method required');
    const { res } = validate({ contact: { email: '' } }, field, validateBody().debug(true));
    expect(res.send.mock.calls[0][0].error[0].message).toMatch(/Contact method required.*email.*phone/);
  });

  test('checks nested objects and works with cleanup and removal of empty fields', () => {
    const field = param('user').isObject().addChildren([
      contact().addChildren([param('email'), param('phone')]),
    ]);
    const body = { user: { contact: { email: '', phone: '123', extra: true } } };
    const builder = validateBody().cleanUp().removeIfEmpty();
    expect(validate(body, field, builder).next).toHaveBeenCalledTimes(1);
    expect(body.user.contact).toEqual({ phone: '123' });
    const { res } = validate({ user: { contact: {} } }, field);
    expect(res.send.mock.calls[0][0].error[0].location).toBe('body.user.contact');
  });

  test('identifies the failing array element with a flat key list', () => {
    const field = param('contacts').isArray().addChild(
      param('item').isObject().anyOneIsRequired(['email', 'phone'])
    );
    const { res } = validate({ contacts: [{ phone: '123' }, {}] }, field);
    expect(res.send).toHaveBeenCalledWith({
      error: [{ location: 'body.contacts[1]', param: 'item', message: 'Invalid Field Error' }],
    });
  });
});
