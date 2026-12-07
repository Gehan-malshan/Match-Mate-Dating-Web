FROM golang:1.26 AS build
WORKDIR /src
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /workload-launcher .

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /workload-launcher /workload-launcher
USER nonroot:nonroot
ENTRYPOINT ["/workload-launcher"]
