import { HttpStatusCode } from "axios";
import IHttpClient from "@/core/IHttpClient";
import Endpoint from "../endpoint";
import StandardErrorResponse from "@/core/models/standardErrorResponse";
import ApiError from "@/core/models/apiError";
import SearchTaxPayerTinRequest from "@/core/models/searchTaxPayerTinRequest";
import SearchTaxPayerTinResponse from "@/core/models/searchTaxPayerTinResponse";
import ValidateTaxPayerTinRequest from "@/core/models/validateTaxPayerTinRequest";

class TaxPayerTinEndpoint extends Endpoint {
    private static readonly relativePath: string = "api/v1.0/taxpayer/";

    constructor(baseURL: URL, httpClient: IHttpClient) {
        super(baseURL, TaxPayerTinEndpoint.relativePath, httpClient);
    }

    public async validateTinAsync(request: ValidateTaxPayerTinRequest, accessToken: string): Promise<boolean> {
        const config = this.getBaseRequestConfig(accessToken);
        const url = `${this.fullUrl}/validate/${request.tin}`;
        const query = {
            "idType": request.idType,
            "idValue": request.idValue,
        };
        const response = await this.httpClient.get(url, query, config);
        if (response.status == HttpStatusCode.Ok) {
            return true;
        }
        return false;
    }

    public async searchTinAsync(request: SearchTaxPayerTinRequest, accessToken: string): Promise<SearchTaxPayerTinResponse> {
        const config = this.getBaseRequestConfig(accessToken);
        const url = `${this.fullUrl}/search/tin`;
        const query = {
            "idType": request.idType,
            "idValue": request.idValue,
            "taxpayerName": request.taxpayerName,
            "fileType": request.fileType,
        }
        const response = await this.httpClient.get(url, query, config);

        if (response.status == HttpStatusCode.Ok) {
            return this.handleResponse<SearchTaxPayerTinResponse>(response, SearchTaxPayerTinResponse);
        }

        const standardErrorResponse = this.handleResponse<StandardErrorResponse>(response, StandardErrorResponse);
        throw new ApiError(`Search tax payer tin not successful: ${standardErrorResponse.errorCode}`, response.status, standardErrorResponse);
    }
}

export default TaxPayerTinEndpoint;