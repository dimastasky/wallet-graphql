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
    description: 'Сумма операции в виде строки с двумя знаками после точки.',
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

  @Field({ description: 'Баланс по завершённым операциям.' })
  balance!: string;

  @Field({ description: 'Баланс за вычетом исходящих резервов.' })
  available!: string;

  @Field(() => [Transaction], {
    description: 'Операции всех статусов, начиная с последней.',
  })
  transactions!: Transaction[];
}

@ObjectType()
export class MonthlyStats {
  @Field({ description: 'Календарный месяц по UTC в формате ГГГГ-ММ.' })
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

  @Field(() => [MonthlyStats], {
    description: 'Доходы, расходы и число операций по месяцам и валютам.',
  })
  monthlyStats!: MonthlyStats[];
}

@ArgsType()
export class UserArgs {
  @Field()
  name!: string;

  @Field(() => Int, {
    defaultValue: 100,
    description: 'Число операций на странице каждого счёта, от 1 до 100.',
  })
  transactionLimit!: number;

  @Field(() => Int, { defaultValue: 0 })
  transactionOffset!: number;
}

@ArgsType()
class OperationArgs {
  @Field({
    description:
      'Положительная сумма в виде строки, до двух знаков после точки.',
  })
  amount!: string;

  @Field({
    description: 'Ключ операции. При повторе запроса используйте тот же ключ.',
  })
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
