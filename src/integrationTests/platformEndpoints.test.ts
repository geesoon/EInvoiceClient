import EInvoiceClientFactory from "@/core/eInvoiceClientFactory";
import IEInvoiceClient from "@/core/IEInvoiceClient";
import GetRecentDocumentRequest from "@/core/models/getRecentDocumentRequest";
import LoginRequest from "@/core/models/loginRequest";
import { configDotenv } from "dotenv";

configDotenv();

/**
 * This is a full integration tests, testing with sandbox env to make sure the sdk is working as intended.
 */
describe('Platform API endpoints', () => {
    let client: IEInvoiceClient;

    beforeAll(async () => {
        let baseUrl = new URL(getConfig(process.env.SANDBOX_URL));
        client = EInvoiceClientFactory.createClient(baseUrl);

        let request: LoginRequest = new LoginRequest();
        request.clientId = getConfig(process.env.ID);
        request.clientSecret = getConfig(process.env.SECRET);
        await client.loginAsync(request);
    })

    describe('LoginEndpoint', () => {
        it('should be able to login successfully', async () => {
            let request: LoginRequest = new LoginRequest();
            request.clientId = getConfig(process.env.ID);
            request.clientSecret = getConfig(process.env.SECRET);

            expect(async () => {
                const response = await client.loginAsync(request);
                expect(response).not.toBeNull();
            }).not.toThrow();
        });

        it('should be able to login as intermediary successfully', async () => {
            let request: LoginRequest = new LoginRequest();
            request.clientId = getConfig(process.env.ID);
            request.clientSecret = getConfig(process.env.SECRET);
            request.onBehalfOf = "someone";

            expect(async () => {
                const response = await client.loginAsync(request);
                expect(response).not.toBeNull();
            }).not.toThrow();
        });
    });

    describe('DocumentEndpoint', () => {
        it('should be able to get all document types successfully', async () => {
            expect(async () => {
                const response = await client.getDocumentTypeAsync();
                expect(response).not.toBeNull();
            }).not.toThrow();
        });

        it('should be able to get document type by id successfully', async () => {
            expect(async () => {
                const response = await client.getDocumentTypeByIdAsync(1);
                expect(response).not.toBeNull();
            }).not.toThrow();
        });

        it('should be able to get recent documents successfully', async () => {
            expect(async () => {
                const request = new GetRecentDocumentRequest();
                const response = await client.getRecentDocumentAsync(request);
                expect(response).not.toBeNull();
            }).not.toThrow();
        });
    });
});

function getConfig(value: string | undefined): string {
    return value ?? "";
}
