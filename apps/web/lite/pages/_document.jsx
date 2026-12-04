import { Head, Html, Main, NextScript } from "next/document";

export default function Document({ __NEXT_DATA__: data }) {
  const route = data.props.pageProps?.route;
  const allowAuth = process.env.NEXT_PUBLIC_FIREBASE_API_KEY && ["login", "signup", "forgot-password"].includes(route);
  const connect = allowAuth ? "https://identitytoolkit.googleapis.com/v1/" :
    ["markets/AAPL", "market-scanner"].includes(route) ? "https://pubmarks.github.io/datasets/stocks/" : "'none'";
  return <Html lang="en"><Head><meta httpEquiv="Content-Security-Policy" content={`connect-src ${connect}`}/></Head><body><Main/><NextScript/></body></Html>;
}
