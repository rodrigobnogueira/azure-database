import { Test, TestingModule } from '@nestjs/testing';
import { AzureTableStorageModule } from '../../../lib';
import { AzuriteModule } from '../modules/azurite.module';
import { AzuriteTable, EventService } from '../services';

describe('issue-259-repro', () => {
    let moduleRef: TestingModule;
    let server: AzuriteTable;
    let service: EventService;

    beforeAll(async () => {
        server = new AzuriteTable(10101);
        await server.start();

        const connectionString = server.getConnectionString();

        moduleRef = await Test.createTestingModule({
            imports: [
                AzureTableStorageModule.forRoot({
                    connectionString,
                    allowInsecureConnection: true,
                }),
                AzuriteModule,
            ],
        }).compile();

        service = moduleRef.get(EventService);
    });

    afterAll(async () => {
        await moduleRef.close();
        server.stop();
    });

    it('handles concurrent updates for two rows in the same partition without cross-row mixing', async () => {
        const partitionKey = 'issue-259-partition';
        const rowKeyA = 'item-a';
        const rowKeyB = 'item-b';

        await service.create({
            partitionKey,
            rowKey: rowKeyA,
            name: 'base-A',
        } as any);

        await service.create({
            partitionKey,
            rowKey: rowKeyB,
            name: 'base-B',
        } as any);

        for (let i = 0; i < 100; i++) {
            await Promise.all([
                service.update(partitionKey, rowKeyA, {
                    partitionKey,
                    rowKey: rowKeyA,
                    name: `A-${i}`,
                } as any),
                service.update(partitionKey, rowKeyB, {
                    partitionKey,
                    rowKey: rowKeyB,
                    name: `B-${i}`,
                } as any),
            ]);

            const [entityA, entityB] = await Promise.all([
                service.find(partitionKey, rowKeyA),
                service.find(partitionKey, rowKeyB),
            ]);

            expect(entityA).toBeDefined();
            expect(entityB).toBeDefined();
            expect(entityA.rowKey).toBe(rowKeyA);
            expect(entityB.rowKey).toBe(rowKeyB);
            expect(entityA.name).toBe(`A-${i}`);
            expect(entityB.name).toBe(`B-${i}`);
        }
    });
});
