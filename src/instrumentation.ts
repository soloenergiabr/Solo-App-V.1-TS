export async function register() {
    console.log('Registering instrumentation');

    // Node-only startup code must stay behind dynamic imports so Edge
    // instrumentation does not bundle Prisma, object storage, or crypto code.
    if (process.env.NEXT_RUNTIME === 'nodejs') {
        const [{ initListeners }, { startGenerationSyncScheduler }, { startNotificationsScheduler }, { startBillsMaintenance }] = await Promise.all([
            import("./backend/init-listeners"),
            import("./backend/generation/sync-scheduler"),
            import("./backend/notifications/scheduler"),
            import("./backend/economia/bills-maintenance"),
        ]);

        initListeners();
        startGenerationSyncScheduler();
        startNotificationsScheduler();
        // Só em produção (mesma chave de ativação do sync de geração).
        if (process.env.GENERATION_SYNC_INTERVAL_MINUTES) startBillsMaintenance();
    }
}
