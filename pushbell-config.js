// eslint-disable-next-line func-names
module.exports = function (RED) {
  function pushbellConfig(n) {
    RED.nodes.createNode(this, n);

    this.name = n.name;

    const token = this.credentials && this.credentials.apiToken;
    if (!token && n.apiKey) {
      // older versions stored the key as plain text in the flow file
      this.warn('The PushBell API key is stored unencrypted in the flow file. Open this configuration node, click Update and deploy to move it to the encrypted credentials.');
    }
    this.apiKey = token || n.apiKey;
  }

  RED.nodes.registerType('pushbell-config', pushbellConfig, {
    credentials: {
      apiToken: { type: 'password' },
    },
  });
};
