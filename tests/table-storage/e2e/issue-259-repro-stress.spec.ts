import { Test, TestingModule } from '@nestjs/testing';
import { AzureTableStorageModule } from '../../../lib';
import { AzuriteModule } from '../modules/azurite.module';
import { AzuriteTable, EventService } from '../services';

describe('issue-259-repro-stress', () => {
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

    it('handles high-concurrency updates for many rows in the same partition without cross-row mixing', async () => {
        jest.setTimeout(180000);

        const partitionKey = 'issue-259-stress-partition';
        const totalRows = 25;
        const iterations = 200;
        const rowKeys = Array.from({ length: totalRows }, (_, idx) => `item-${idx}`);

        await Promise.all(
            rowKeys.map((rowKey) =>
                service.create({
                    partitionKey,
                    rowKey,
                    name: `base-${rowKey}`,
                } as any),
            ),
        );

        for (let i = 0; i < iterations; i++) {
            await Promise.all(
                rowKeys.map((rowKey) =>
                    service.update(partitionKey, rowKey, {
                        partitionKey,
                        rowKey,
                        name: `value-${rowKey}-iter-${i}`,
                    } as any),
                ),
            );

            const entities = await Promise.all(rowKeys.map((rowKey) => service.find(partitionKey, rowKey)));

            entities.forEach((entity, idx) => {
                const expectedRowKey = rowKeys[idx];
                expect(entity).toBeDefined();
                expect(entity.rowKey).toBe(expectedRowKey);
                expect(entity.partitionKey).toBe(partitionKey);
                expect(entity.name).toBe(`value-${expectedRowKey}-iter-${i}`);
            });
        }
    });
});
