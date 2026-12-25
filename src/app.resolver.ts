import { Args, Info, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { GraphQLResolveInfo } from 'graphql';
import { LedgerService } from './wallet/ledger.service.js';
import { walletSelection } from './wallet/selection.js';
import { WalletService } from './wallet/wallet.service.js';
import {
  AccountArgs,
  Transaction,
  TransferArgs,
  User,
  UserArgs,
} from './wallet/wallet.types.js';

@Resolver()
export class AppResolver {
  constructor(
    private readonly wallet: WalletService,
    private readonly ledger: LedgerService,
  ) {}

  @Query(() => String)
  ping(): string {
    return 'pong';
  }

  @Query(() => User, {
    nullable: true,
    description: 'Счета, история и статистика пользователя по точному имени.',
  })
  user(@Args() args: UserArgs, @Info() info: GraphQLResolveInfo) {
    return this.wallet.user(args, walletSelection(info));
  }

  @Mutation(() => Transaction, { description: 'Пополнение счёта.' })
  deposit(@Args() { accountId, ...args }: AccountArgs) {
    return this.ledger.post({
      ...args,
      accountFromId: null,
      accountToId: accountId,
    });
  }

  @Mutation(() => Transaction, {
    description: 'Списание в пределах доступного остатка.',
  })
  withdraw(@Args() { accountId, ...args }: AccountArgs) {
    return this.ledger.post({
      ...args,
      accountFromId: accountId,
      accountToId: null,
    });
  }

  @Mutation(() => Transaction, {
    description: 'Перевод между счетами в одной валюте.',
  })
  transfer(@Args() { fromAccountId, toAccountId, ...args }: TransferArgs) {
    return this.ledger.post({
      ...args,
      accountFromId: fromAccountId,
      accountToId: toAccountId,
    });
  }
}
