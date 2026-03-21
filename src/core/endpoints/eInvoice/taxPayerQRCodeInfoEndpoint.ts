import { HttpStatusCode } from "axios";
import IHttpClient from "@/core/IHttpClient";
import Endpoint from "../endpoint";
import SearchTaxPayerQRCodeInfoRequest from "@/core/models/searchTaxPayerQRCodeInfoRequest";
import SearchTaxPayerQRCodeInfoResponse from "@/core/models/SearchTaxPayerQRCodeInfoResponse";
import StandardErrorResponse from "@/core/models/standardErrorResponse";
import ApiError from "@/core/models/apiError";

class TaxPayerQRCodeInfoEndpoint extends Endpoint {
    private static readonly relativePath: string = "api/v1.0/taxpayer/qrcodeinfo"

    constructor(baseURL: URL, httpClient: IHttpClient) {
        super(baseURL, TaxPayerQRCodeInfoEndpoint.relativePath, httpClient);
    }

    public async searchQRCodeInfo(request: SearchTaxPayerQRCodeInfoRequest, accessToken: string): Promise<SearchTaxPayerQRCodeInfoResponse> {
        const config = this.getBaseRequestConfig(accessToken);
        const url = `${this.fullUrl}/${request.qrCodeText}`;
        const response = await this.httpClient.get(url, {}, config);

        if (response.status == HttpStatusCode.Ok) {
            return this.handleResponse<SearchTaxPayerQRCodeInfoResponse>(response, SearchTaxPayerQRCodeInfoResponse);
        }

        const standardErrorResponse = this.handleResponse<StandardErrorResponse>(response, StandardErrorResponse);
        throw new ApiError(`Search tax payer QR code info not successful: ${standardErrorResponse.errorCode}`, response.status, standardErrorResponse);
    }
}

export default TaxPayerQRCodeInfoEndpoint;