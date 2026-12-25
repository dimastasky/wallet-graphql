import { ApolloDriver, type ApolloDriverConfig } from '@nestjs/apollo';
import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { AppResolver } from './app.resolver.js';
import { HealthController } from './health.controller.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { LedgerService } from './wallet/ledger.service.js';
import { WalletService } from './wallet/wallet.service.js';

@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: true,
      graphiql: false,
      introspection: process.env.NODE_ENV !== 'production',
      includeStacktraceInErrorResponses: false,
      maxRecursiveSelections: 128,
      hideSchemaDetailsFromClientErrors: true,
      parseOptions: { maxTokens: 1000 },
      formatError(error) {
        if (error.extensions?.code === 'INTERNAL_SERVER_ERROR') {
          return {
            message: 'Internal server error',
            extensions: { code: 'INTERNAL_SERVER_ERROR' },
          };
        }
        return error;
      },
    }),
    PrismaModule,
  ],
  controllers: [HealthController],
  providers: [AppResolver, WalletService, LedgerService],
})
export class AppModule {}
