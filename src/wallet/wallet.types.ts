import {
  ArgsType,
  Field,
  GraphQLISODateTime,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { TransactionStatus } from '../generated/prisma/client.js';

registerEnumType(TransactionStatus, { name: 'TransactionStatus' });

@ObjectType()
export class Transaction {
  @Field(() => Int)
  id!: number;

  @Field({
    description: 'Positive transfer amount as a fixed-point decimal string.',
  })
  amount!: string;

  @Field(() => GraphQLISODateTime)
  createdAt!: Date;

  @Field(() => TransactionStatus)
  status!: TransactionStatus;

  @Field(() => Int, { nullable: true })
  accountFromId!: number | null;

  @Field(() => Int, { nullable: true })
  accountToId!: number | null;

  @Field(() => Int, { nullable: true })
  parentId!: number | null;
}

@ObjectType()
export class Account {
  @Field(() => Int)
  id!: number;

  @Field()
  currency!: string;

  @Field()
  balance!: string;

  @Field()
  available!: string;

  @Field(() => [Transaction], {
    description: 'Newest first. Includes pending and failed attempts.',
  })
  transactions!: Transaction[];
}

@ObjectType()
export class MonthlyStats {
  @Field({ description: 'UTC calendar month (YYYY-MM).' })
  month!: string;

  @Field()
  currency!: string;

  @Field()
  income!: string;

  @Field()
  expense!: string;

  @Field(() => Int)
  count!: number;
}

@ObjectType()
export class User {
  @Field()
  name!: string;

  @Field(() => [Account])
  accounts!: Account[];

  @Field(() => [MonthlyStats])
  monthlyStats!: MonthlyStats[];
}

@ArgsType()
export class UserArgs {
  @Field()
  name!: string;

  @Field(() => Int, {
    defaultValue: 100,
    description: 'Per account, 1 to 100.',
  })
  transactionLimit!: number;

  @Field(() => Int, { defaultValue: 0 })
  transactionOffset!: number;
}

@ArgsType()
class OperationArgs {
  @Field({
    description:
      'A positive decimal string with at most two fractional digits.',
  })
  amount!: string;

  @Field({ description: 'Unique per operation, reused only for retries.' })
  idempotencyKey!: string;
}

@ArgsType()
export class AccountArgs extends OperationArgs {
  @Field(() => Int)
  accountId!: number;
}

@ArgsType()
export class TransferArgs extends OperationArgs {
  @Field(() => Int)
  fromAccountId!: number;

  @Field(() => Int)
  toAccountId!: number;
}
