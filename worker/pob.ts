import { allowedPobOrigins, pobProxyResponse } from "../src/domain/pobProxy";

export interface PobWorkerEnv {
  ALLOWED_ORIGINS?: string;
}

export default {
  fetch(request: Request, env: PobWorkerEnv): Promise<Response> {
    return pobProxyResponse(request, allowedPobOrigins(env.ALLOWED_ORIGINS));
  },
};
