import { Head, Html, Main, NextScript } from "next/document";

export default function Document({ __NEXT_DATA__: data }) {
  const route = data.props.pageProps?.route;
  const allowAuth = process.env.NEXT_PUBLIC_FIREBASE_API_KEY && ["login", "signup", "forgot-password"].includes(route);
  return <Html lang="en"><Head>{!allowAuth && <meta httpEquiv="Content-Security-Policy" content="connect-src 'none'"/>}</Head><body><Main/><NextScript/></body></Html>;
}
