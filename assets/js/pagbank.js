// =====================================================
// PAGBANK API INTEGRATION
// PIX QR Code - Depósito e Saque via Vercel Proxy
// =====================================================

const PagBankAPI = {

  // Cria pedido PIX QR Code para depósito
  async createPixDeposit(userId, amount, userInfo) {
    const orderId = "ref_" + Date.now();
    const expirationDate = new Date(Date.now() + 30 * 60 * 1000); // 30 min
    const isoExpiration = expirationDate.toISOString().replace(/\.\d{3}Z$/, '-03:00');

    const payload = {
      reference_id: orderId,
      customer: {
        name: userInfo.name,
        email: userInfo.email,
        tax_id: userInfo.taxId || "12345678909",
        phones: [{ country: "55", area: "11", number: "999999999", type: "MOBILE" }]
      },
      items: [{
        name: "Depósito de Saldo BlockPay",
        quantity: 1,
        unit_amount: Math.round(amount * 100)
      }],
      qr_codes: [{
        amount: { value: Math.round(amount * 100) },
        expiration_date: isoExpiration
      }],
      notification_urls: [ window.location.origin + "/webhook" ]
    };

    try {
      const response = await fetch('/api/pagbank/deposit', {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const data = await response.json();

      if (!response.ok) {
        console.error("PagBank Proxy Error:", data);
        return { error: data.error_messages?.[0]?.description || data.error || "Erro ao criar pedido PIX" };
      }

      const qrCode = data.qr_codes?.[0];
      if (!qrCode) return { error: "QR Code não gerado" };

      return {
        success: true,
        orderId: data.id,
        referenceId: orderId,
        qrCodeText: qrCode.text,
        qrCodeImgUrl: qrCode.links?.find(l => l.media === "image/png")?.href,
        qrCodeId: qrCode.id,
        expiresAt: qrCode.expiration_date,
        amount: amount
      };

    } catch (err) {
      console.error("PagBank fetch error:", err);
      return { error: "Erro de conexão com o servidor de pagamentos" };
    }
  },

  // Consulta status do pedido
  async checkOrderStatus(orderId) {
    try {
      const response = await fetch(`/api/pagbank/status?id=${orderId}`, {
        method: "GET"
      });
      const data = await response.json();
      
      if (!response.ok) return { status: "WAITING" };

      const charge = data.charges?.[0];
      return {
        status: charge?.status || data.status || "WAITING",
        paidAt: charge?.paid_at,
        amount: charge?.amount?.value ? charge.amount.value / 100 : null
      };
    } catch {
      return { status: "WAITING" };
    }
  },

  // Saque via PIX (transferência)
  async createPixWithdrawal(userId, amount, pixKey, pixKeyType) {
    const payload = {
      amount: { value: Math.round(amount * 100) },
      receiver: {
        key: {
          type: pixKeyType,
          value: pixKey
        }
      }
    };

    try {
      const response = await fetch(`/api/pagbank/withdraw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const data = await response.json();

      if (!response.ok) {
        return { error: data.error_messages?.[0]?.description || data.error || "Erro ao processar saque" };
      }

      return {
        success: true,
        transferId: data.id,
        status: data.status,
        amount: amount
      };
    } catch (err) {
      return { error: "Erro de conexão com o servidor de pagamentos" };
    }
  }
};
