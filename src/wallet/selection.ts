import { isObjectType, type FieldNode, type GraphQLResolveInfo } from 'graphql';
import { collectSubfields } from 'graphql/execution/collectFields.js';

// Use GraphQL's field collection so aliases, fragments and @skip/@include
// have the same meaning for database reads and response serialization.
export function walletSelection(info: GraphQLResolveInfo) {
  const { schema, fragments, variableValues, fieldNodes } = info;

  function fields(typeName: string, nodes: readonly FieldNode[]) {
    const type = schema.getType(typeName);
    if (!isObjectType(type)) throw new Error(`Missing object type ${typeName}`);
    const selections = collectSubfields(
      schema,
      fragments,
      variableValues,
      type,
      nodes,
    );
    return Array.from(selections.values()).flat();
  }

  const user = fields('User', fieldNodes);
  const accounts = user.filter((node) => node.name.value === 'accounts');
  return {
    accounts: accounts.length > 0,
    transactions: fields('Account', accounts).some(
      (node) => node.name.value === 'transactions',
    ),
    monthlyStats: user.some((node) => node.name.value === 'monthlyStats'),
  };
}
