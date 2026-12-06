/**
 * NestJS Platform Bridge for ZypoOps One Operations API (ZOP-F-008).
 *
 * Bridges the preserved Sprint 3R.3 NestJS OperationsModule (TenantDatabase and
 * domain services) with the HTTP/BFF runtime so there is a single documented
 * backend composition root without breaking the existing NODE_ENV=production
 * governance guard or OD05/OD08 approval gates.
 */

import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { OperationsModule } from '../app.ts';

export class OpsPlatformRuntimeModule {}
Module({
  imports: [OperationsModule],
  exports: [OperationsModule],
})(OpsPlatformRuntimeModule);

export async function createOpsPlatformContext() {
  return NestFactory.createApplicationContext(OpsPlatformRuntimeModule, {
    logger: ['error', 'warn'],
  });
}
